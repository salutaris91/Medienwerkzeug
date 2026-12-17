# Rohoutput `produktberater` — Kreativteam-Sitzung 2026-12-17, Modus `beratung`

> Ungekürzter Rohoutput des Subagenten `produktberater` (Scope-Wächter, Alltagsnutzen, MVP-Drang).
> Basis: `marktrecherche.md` + Faktenpaket des Auftrags. Schreibgeschützte Vorab-Beratung, kein Bauplan.

---

# Produktberatung: Heuristische Sammlungs-Vorschläge (#114 Vorstufe)

## 1. Heuristik-Design: Option A, B oder C?

**Empfehlung: Option A als Kern, Option C degradiert auf „Regel-Vorschlag beim Bearbeiten".**

**Begründung:**

Option B (rein manuelle Regeln je Sammlung) ist Kometa-YAML im UI-Kleid — Alex müsste für jede Sammlung selbst Keywords, Genres und Präfixe zusammenstellen. Das ist zum einen Arbeit (bei 10+ Sammlungen schnell 30+ Minuten Einrichtzeit), zum anderen fehlt das Fachwissen über TMDb-Keyword-Nomenklatur (die Live-Messung zeigt: `duringcreditsstinger`, `metereologist`, `high‑stakes mission` mit U+2011 — solche Fallstricke erwartet man nicht).

Option C (Lernen aus bestehenden Titeln) als **Hauptmechanismus** hat ein Grundproblem: Er funktioniert erst ab ~10 Titeln pro Sammlung zuverlässig, und die abgeleiteten „Fingerabdrücke" sind nicht erklärbar. Wenn das System „Afrika" vorschlägt, weil 8 von 12 bestehenden Afrika-Titeln `safari` als Keyword haben — warum wird dann „Sahara" ausgeschlossen? Alex kann das nicht nachvollziehen, nicht korrigieren, und bei Ausreißern (ein Komödie in Afrika-Sammlung) kippt der ganze Fingerabdruck. Bei Solo-Nutzer mit ~10–20 Sammlungen ist der Wartungsaufwand für C unverhältnismäßig zum Nutzen.

**Der MVP-Schnitt (Option A):**
- **Zentrales, fest eingebautes Themenlexikon** (~30–50 Einträge) als Python-Dict: Sammlungsnamen-Stamm → {EN-Keywords, DE-Signale, optionale Genre-Leitplanken}. Dieses Lexikon wird mit dem Code ausgeliefert, nicht vom Nutzer gepflegt.
- **Per-Sammlung optionale Leitplanken** im bestehenden Profil-JSON (`match_media_types`, `match_genres_required`, `match_genres_excluded`, `max_fsk`, `filename_prefixes`, `custom_search_words`). Default: alle leer = Lexikon entscheidet allein. Alex kann sie im Sammlungs-Bearbeiten-Dialog setzen, muss aber nicht.
- **Option C nur als „Aufräumen"-Hilfe:** Wenn Alex eine bestehende Sammlung bearbeitet und sie hat bereits 8+ Titel, kann das System sagen: *„Unter den vorhandenen Titeln kommen die Schlagwörter `safari`, `wildlife`, `savanna` häufig vor — als Suchwörter ergänzen?"* — rein optional, 1-Klick, nie automatisch.

**Wartungslast:** Das zentrale Lexikon wird mit dem Code versioniert. Neue Sammlungsthemen erfordern eine Code-Erweiterung — aber das ist genau die richtige Stelle für Alex' Engpass: Er meldet „mir fehlt Sammlung X", und das Lexikon wird im nächsten Gate-A2-Lauf ergänzt. Per-Sammlung-Leitplanken sind UI-Pflege, kein Code.

---

## 2. Vorschlags-Spam vermeiden

**Ehrliche Grenze:** Eine Heuristik ohne KI ist immer eine UND-Kette aus harten Signalen. Kein fragiler Pseudo-KI-Regelmotor mit Gewichten, Scoring oder Schwellwerten — das wird undurchschaubar und erzeugt genau den „Warum wurde das vorgeschlagen?"-Frust, den Alex nicht will.

**Mindest-Qualitätsregeln (alle verpflichtend, keine davon allein ausreichend):**

| Regel | Warum |
|---|---|
| **Genre allein triggt nie.** | „Thriller" trifft 40% aller Filme. Genre ist nur Verstärker, nie Auslöser. |
| **Mindestens 1 Keyword-Treffer (TMDb EN oder DE-Signal) ist Pflicht.** | Keywords sind das schärfste Signal („disaster movie", „christmas", „world war ii"). |
| **Keyword-Treffer muss lexikon-gemappt sein.** | Nicht jedes TMDb-Keyword wird ausgewertet — nur die im Lexikon eingetragenen. `duringcreditsstinger`, `independent film`, `sequel` stehen auf der Stoppwort-Liste. |
| **Mehrfach-Treffer verstärken, ersetzen aber keine Diversität.** | 3 Keyword-Treffer aus derselben Lexikon-Kategorie = stark. 1 Keyword + 1 Dateinamen-Präfix = stärker als 2 Keywords allein. |
| **Ruheschwelle:** Wenn eine Lexikon-Regel >25% aller lokal vorhandenen Filme triggern würde, wird sie als „zu breit" markiert und nur mit Zusatzsignal gezeigt. | Verhindert, dass „Spannende Filme" bei jedem Thriller anschlägt. |

**Wo ist die Grenze zur KI?** Die Heuristik arbeitet mit **transparenten, vorab benennbaren Kriterien** — Alex kann für jeden Vorschlag in einem Satz sagen, warum er kam („Weihnachten, weil Keyword `christmas` + Dateiname `Sonntagsmärchen`"). Sobald eine Regel „verstehe, dass der Plot von einem Trauma handelt" erfordert, ist es KI — und die bleibt bewusst in #114 Stufe 1–4. Kein Gradient, kein Scoring, kein „ähnlich wie".

---

## 3. Datenbank: Reichen die vorhandenen Quellen?

**Ja, für das MVP klar ausreichend.**

| Quelle | Status | Mehrwert |
|---|---|---|
| **TMDb Keywords** | 0 Zusatz-Requests (ein Komma an `append_to_response`) | Hauptsignal. EN, aber präzise. |
| **TVDB Tags** | 0 Zusatz-Requests (TV-Serien `extended`) | Nur Serien, EN, setting/genre-subtypes. Nischensignal. |
| **DE Plot (`overview de-DE`)** | Bereits im Abruf vorhanden | Ergänzt Keywords (Mafia-Fall: Motiv nur im DE-Plot). |
| **Dateiname / Sendeplatz-Präfix** | Lokal, sofort verfügbar | Schnellstes, zuverlässigstes Signal für Mediathek-Titel. |

**Was ich aktiv ablehne:**
- **Wikidata P921:** 300–1500 ms Latenz, bei 2026er Filmen fast immer leer, SPARQL-Endpunkt mit striktem Rate-Limit. Kein MVP-Material. (Als später Doku-Fallback in #109 korrekt einsortiert.)
- **MDBList/Trakt:** Zusätzlicher API-Key, Freemium-Limits, aggregiert ohnehin nur TMDb-Daten. Null Mehrwert für Alex als Solo-Nutzer.

**Ehrliche Lücke:** Fremdsprachige Filme (türkisch, japanisch) haben oft nur 0–2 TMDb-Keywords und keinen DE-Plot. Für diese Filme wird die Heuristik schweigen — und das ist akzeptabel. Alex kann sie manuell zuordnen. KI-Stufe 1–4 kann diese Lücke später schließen.

---

## 4. Emby-`<tag>`-Falle

**Bestätigt: Flüchtig im Matcher halten, niemals in NFOs schreiben.**

Die Live-Messung zeigt: „Stop! That! Train!" hat 15 Keywords, darunter `duringcreditsstinger`, `metereologist` (Tippfehler), `female president`. Schreibt man die als `<tag>` in die NFO, hat Emby dauerhaft 15 neue Tags in der globalen Tag-Ansicht — bei hunderten Filmen wird Embys Tag-Browser unbenutzbar.

**Gibt es einen legitimen Fall, Tags DOCH in Emby zu sehen?** Ja, aber ein anderer: Wenn Alex **manuell kuratierte, DE-übersetzte Tags** pro Sammlung definieren will (z. B. „Katastrophenfilm", „Weihnachtsfilm" als 1–2 saubere Tags statt 15 EN-Roh-Keywords). Das ist aber ein eigenständiges Feature („Sammlungs-Tags für Emby") und gehört nicht in #114. Die Heuristik arbeitet ausschließlich intern — Emby sieht nur das `<set>`, das es bereits aus #112 kennt.

---

## 5. UI-Alltagssprache

**Empfehlung: Eine ruhige Vorschlags-Zeile, genau wie beschrieben.**

Konkret im bestehenden `renderCollectionsPicker`: Unter dem Suchfeld, oberhalb der Chip-Liste, erscheint eine dezent abgesetzte Zeile (gestrichelt, Sekundärfarbe):

> *„Passend dazu: Weihnachten · Schlagwort"*

Klick → Sammlung wird zum Selection hinzugefügt (genau wie das bestehende TMDb-Banner in `renderTmdbCollectionBanner`). Keine Begründungs-Expansion, kein Filter-Baukasten, kein „Warum?"-Popover. Wenn Alex die Zeile ignoriert, passiert nichts. Wenn er klickt, ist es ein 1-Klick-Abschluss.

**Was ich STREICHE, wenn es nicht MVP ist:**
- ❌ Filter-Baukasten (Genre-Dropdown, FSK-Slider, UND/ODER-Toggle) — kommt nicht.
- ❌ „Regeln bearbeiten"-Dialog pro Sammlung — kommt erst in Etappe 2, wenn Alex ihn braucht.
- ❌ „Würde aktuell X Titel vorschlagen"-Vorschau — wertvoll, aber nicht im ersten Handtest.
- ❌ Mehrere Vorschlags-Zeilen — maximal 2–3 Chips, sonst wird es laut.
- ❌ Separate „Sammlungs-Vorschläge"-Seite oder -Tab — alles lebt im bestehenden Picker.

**Wie einfach muss die Einrichtung sein?** Alex legt eine Sammlung an (Name + Beschreibung, wie heute in #112). Das System erkennt aus dem Namen automatisch das Lexikon-Thema. Fertig. Keine Regel-Eingabe, kein Keyword-Setup. Wenn die Vorschläge nicht passen, kann Alex in Etappe 2 die Leitplanken der Sammlung anpassen — aber der Regelfall ist: Name reicht.

---

## 6. ROADMAP #114-Verzahnung

**Sendeplatz-Präfixe in dieselbe Vorschlags-Kette integrieren — nicht trennen.**

Der Grund: Ein Sendeplatz-Präfix (`Sonntagsmärchen - Die Sterntaler.mp4`) ist das **stärkste Signal, das wir haben** — es ist ein exakter Name-Match auf eine bestehende Sammlung. Das ist kein eigener Mechanismus, sondern ein Lexikon-Eintrag mit `filename_prefixes: ["Sonntagsmärchen", "Sechs auf einen Streich", "Märchenperlen"]`. Derselbe Matcher, dieselbe Vorschlags-Zeile, dieselbe UX.

**Reihenfolge im MVP:**
1. **Dateinamen-Präfix** (stärkstes Signal, einfachster Code) — inkl. der `parts[0]`/`parts[1]`-Korrektur in `scan-project` und `inbox/analyze`.
2. **TMDb-Keyword-Match** gegen Lexikon (zweithärtestes Signal).
3. **DE-Plot-Signale** (Wortstamm-Präfix auf `overview de-DE`, z. B. `weihnacht*` → Weihnachten).
4. **Genre als Verstärker** (nie Auslöser).

**Quick Win „Würde aktuell X Titel vorschlagen"-Vorschau:** Später. Die Vorschau erfordert einen Bestands-Scan über alle NFOs, und der ist nur sinnvoll, wenn der Matcher selbst bereits stabil ist. Im ersten Handtest reicht es, an 3–5 realen Inbox-Filmen zu sehen, ob der Vorschlag stimmt.

---

## 7. Etappen-Schnitt

### Etappe 1 (erster Gate-A2-Lauf, risikoarm, erster Handtest auf NAS)

**Ziel:** Alex sieht bei einem neuen Film im Picker eine ruhige Vorschlags-Zeile.

**Backend (~200 Zeilen Python):**
- `fetch_movie_nfo_data`: `keywords` an `append_to_response` anhängen (1 Zeile, 0 neue Requests). Analog für TV.
- Unicode-Normalisierung: NFKC + Bindestrich-Folding (U+2010–U+2015, U+2212 → `-`), Casefolding. ~30 Zeilen.
- Stoppwort-Liste für TMDb-Keywords (`duringcreditsstinger`, `aftercreditsstinger`, `independent film`, `sequel`, `prequel`, `based on novel or book`, `fiction`, …). ~10 Zeilen.
- **Zentrales Lexikon** als Python-Dict: ~30–50 Einträge, z. B. `"weihnacht*": {"keywords_en": {"christmas", "santa claus", "xmas"}, "signals_de": {"weihnacht*", "advent*", "heilig abend", "heiliger abend"}}`. ~100 Zeilen.
- **Matcher-Funktion:** Nimmt Filmmetadaten (Titel, Keywords, Genres, DE-Plot, Dateiname) + Liste vorhandener Sammlungen → liefert ranked list of `(collection_id, reason_string)`. ~80 Zeilen.
- **Sendeplatz-Präfix-Erkennung** in `scan-project` / `inbox/analyze`: Bekannte Präfixe vor ` - `/` – `/`: ` ` erkennen, `parts[1]` als Suchtitel vorbelegen, Präfix als Sammlungs-Vorschlag mitgeben. ~40 Zeilen.

**Frontend (~50 Zeilen JS):**
- Neuer Endpunkt `/api/collections/suggest` (oder in bestehenden Metadata-Response eingebettet).
- In `renderCollectionsPicker`: 1–3 Vorschlags-Chips mit Begründung („Weihnachten · Schlagwort") unter dem Suchfeld.
- Klick → `addCollection(entry)` (bestehende API aus #112).

**Alex-Engpass:** Lexikon-Review. Alex muss die ~30–50 Lexikon-Einträge sichten und sagen, ob die Zuordnung zu seinen bestehenden Sammlungen stimmt. Das ist 15–30 Minuten Lesearbeit, keine Code-Arbeit.

**Erster Handtest:** 3 Inbox-Filme + 2 bestehende Sammlungszuordnungen prüfen. Erwartung: Bei „Stop! That! Train!" wird „Katastrophenfilme" vorgeschlagen. Bei „Sonntagsmärchen - Die Sterntaler" wird „Sonntagsmärchen" vorgeschlagen UND der Suchtitel auf „Die Sterntaler" korrigiert.

### Etappe 2 (zweiter Gate-A2-Lauf, nach Handtest-Bewährung)

**Ziel:** Alex kann Leitplanken pro Sammlung setzen; Bestands-Vorschau.

- Per-Sammlung-Leitplanken im Profil-JSON (`match_media_types`, `match_genres_*`, `max_fsk`, `filename_prefixes`, `custom_search_words`).
- Sammlungs-Bearbeiten-Dialog: Leitplanken-Editor (einfache Chips, kein Regel-Baukasten).
- „Würde aktuell X Titel vorschlagen"-Vorschau im Bearbeiten-Dialog.
- DE-Plot-Signal: Wortstamm-Präfix-Matching auf `overview de-DE`.
- TVDB-Tags für Serien integrieren.

**Was bewusst nach hinten fällt:**
- KI-Stufe 1–4 (eigener Ticket-Rahmen in #114).
- Bestands-Kurator (NAS-weiter Scan mit KI).
- Wikidata / MDBList.
- Sammlungs-Tags für Emby.

---

## Offene Fragen & Prüfhinweise für den Bauplan

1. **Lexikon-Scope zum Start:** Die ~30–50 Einträge müssen Alex' reale Sammlungen abdecken. **Am Code prüfen:** Welche Sammlungsnamen existieren heute auf dem NAS (`data/collections/*.json` → `name`-Felder)? Das Lexikon muss mindestens diese abdecken, sonst sieht Alex beim ersten Handtest keine Vorschläge für seine eigenen Sammlungen.

2. **API-Asymmetrie Keywords:** Bei Filmen liegt die Liste unter `data["keywords"]["keywords"]`, bei TV unter `data["keywords"]["results"]` (in der Marktrecherche verifiziert). **Im Bauplan darauf achten,** dass der Matcher beide Pfade kennt und die TV-Variante nicht übersehen wird.

3. **Timing des Keyword-Abrufs:** `fetch_movie_nfo_data` wird aufgerufen, wenn Alex im Film-Assistent Schritt 1 die Metadaten abruft. Die Vorschlags-Zeile in Schritt 2 braucht die Keywords also bereits in Schritt 1. **Prüfen:** Werden die Keywords in der Response an das Frontend durchgereicht, oder müssen sie separat angefragt werden?

4. **Sendeplatz-Präfix und `scan-project`:** Die Korrektur von `parts[0]` → `parts[1]` bei bekannten Präfixen ändert das Suchverhalten. **Risiko:** Wenn ein Präfix falsch erkannt wird (z. B. ein Film heißt zufällig „Sonntagsmärchen"), wird der falsche Titel gesucht. **Absicherung:** Präfix-Erkennung nur bei exaktem Match + Trenner (` - `, ` – `, `: `), nie bei Teilwort.

5. **Sammlungen ohne sprechenden Namen:** „Alex' Lieblingsfilme", „Mal anschauen" — diese Sammlungen werden von der Heuristik nie vorgeschlagen. **Das ist akzeptabel**, aber die UI sollte nicht so tun, als ob sie es versuchen würde. Keine leere Vorschlags-Zeile anzeigen.

6. **Dokus ohne TMDb-Eintrag:** Wenn ein Doku-Titel keinen TMDb-Treffer hat, gibt es keine Keywords. **Fallback:** Nur Dateiname + DE-Plot (sofern aus Mediathek vorhanden). Wenn beides fehlt: kein Vorschlag. **Im Bauplan darauf achten,** dass der Matcher gracefully mit leeren Keyword-Listen umgeht.

7. **Unicode-Tippfehler in TMDb-Keywords:** `metereologist` statt `meteorologist`. Das Lexikon sollte bekannte Tippfehler als Aliase enthalten — oder die Normalisierung muss Tippfehler-tolerant sein. **Empfehlung:** Stoppwort-Liste + bekannte Alias-Tabelle für häufige TMDb-Typos, kein Fuzzy-Matching.

8. **Performance:** Der Matcher läuft bei jedem Film-Import. Mit ~50 Lexikon-Einträgen und einfachem String-Matching ist das <5 ms. **Aber:** Wenn die DE-Plot-Prüfung Wortstamm-Präfixe auf 700-Zeichen-Plots anwendet, sollte die Plot-Prüfung nach der Keyword-Prüfung kommen (schnellster Pfad zuerst).

9. **Thread-Safety:** Das Lexikon ist read-only (Python-Dict, zur Ladezeit gebaut). Kein Lock nötig. Die Sammlungsliste wird über `list_collections()` geladen (bereits gehärtet mit `_collections_lock`). **Passt.**

10. **Teststrategie:** Parametrisierte Tests mit den 3 Inbox-Filmen + 6 Kontrollstichproben aus der Marktrecherche als Fixtures. Jeder Test prüft: `(film_metadata, existing_collections) → expected_suggestions`. Das ist deterministisch testbar, kein Mock-Overhead.

---

## Offener Informationsbedarf

- **Reale Sammlungsliste auf Alex' NAS:** Ich kenne die Beispiele („Weihnachten", „Doku - Entdeckung der Welt (ÖR)", „Doku - Checker Tobi", „Doku - Afrika"), aber nicht die Vollständigkeit. Für das Lexikon muss ich wissen: Gibt es weitere Sammlungen, die das Lexikon abdecken muss? **Alex: Bitte die vollständige Liste der bestehenden Sammlungen nennen.**
- **FSK-Verteilung:** Alex' Sammlungen haben keine FSK-Beschränkung — aber wenn er z. B. „Kinderfilme" anlegt, braucht die Heuristik `max_fsk: 12`. **Ist das ein Etappe-1-Thema oder reicht Etappe 2?**

---

## Executive Recommendation

**Empfehlung:** Option A (zentrales Lexikon + optionale Leitplanken pro Sammlung) als MVP in einer schlanken Gate-A2-Etappe umsetzen. TMDb-Keywords an den bestehenden Abruf anhängen (0 Zusatz-Requests), ~30–50 Lexikon-Einträge hart einbauen, einen deterministischen Matcher schreiben, eine ruhige Vorschlags-Zeile im bestehenden Picker zeigen. Sendeplatz-Präfix-Erkennung in denselben Matcher integrieren (ist nur ein weiteres Signal).

**Trade-off/Risiko:** Das zentrale Lexikon bedeutet, dass neue Sammlungsthemen eine Code-Änderung erfordern — aber das ist die richtige Stelle für Alex' Engpass (Review, nicht Code). Die Alternative (per-Sammlung-Regeln als Hauptmechanismus) verschiebt die Wartungslast auf Alex' UI-Pflege und erzeugt bei 10+ Sammlungen mehr Reibung als ein gut gepflegtes Lexikon. Option C (Lernen aus Bestand) als Hauptmechanismus ist bei <10 Titeln pro Sammlung unzuverlässig und nicht erklärbar — als optionale „Aufräumen"-Hilfe in Etappe 2 ist sie richtig einsortiert.

**Der schmalste Nutzenpfad bis zum ersten Handtest:** Ein Film-Import → Picker zeigt „Katastrophenfilme · Schlagwort" → Alex klickt → Sammlung wird zugewiesen. Drei Inbox-Filme als akzeptanzkriterium-Tests. Alles andere (Leitplanken-Editor, Bestands-Vorschau, KI) kommt danach.
