<!-- Mechanisch extrahierter Rohoutput (opencode-guarded-run.py) | Root-Session: ses_d4e74b6adffezR3pc59MJSCuXg | Rolle: produktberater | Session: ses_d4e7428abffe1m3wyhkQ3W9IBI | Modell: opencode-go/claude-haiku-5-5 -->

## Kurzfassung

Ich empfehle ein **festes, einziges Kinder-Freigabe-Tag** statt eines allgemeinen Tag-Systems. Das wirkt in Emby über die Whitelist der Benutzerrechte und lässt sich ohne Regel-Engine, Regex oder KI bedienen. Der Wizard bekommt dafür einen Schalter in Schritt 2, keinen neuen Schritt. Der Bestand wird nur über einen Dry-Run mit Vorher/Nachher geändert. Der Emby-Sync ist eine Entscheidung für dich, weil er die Wirkung sofort bringt, aber eine eigene Schreib- und Fehlerfläche mitbringt. Vor dem Bau brauche ich von dir zwei Antworten (unten).

## Antworten auf deine Fragen

**1. Kindersicherungs-Tags vs. allgemeines Tag-System**
Empfehlung: festes Freigabe-Tag. Ein allgemeines System erzeugt beliebige Tags, die in Emby-Benutzerrechten niemand mehr pflegt. Das ist genau die Wartungsfalle für Tag 2. Ein festes Tag hat genau einen Zweck: "Darf Kinder-Account X sehen?". Der Name des Tags legst du fest.
*Trade-off:* Andere Zwecke (z. B. "Weihnachten") brauchen später eine eigene Erweiterung. Das ist bewusst gewollt.

**2. Schlankster Regelumfang**
Im MVP keine Regeln. Ein Medium bekommt das Tag manuell (Einzel oder Bulk aus Vorschlagsliste). Die vorhandenen Profil-Regeln (`match_tags`, `match_terms`, `exclude_genres`) bleiben für Sammlungen zuständig und sind nicht die Freigabe-Logik. Eine Regel wie "FSK ≤ 12 bekommt automatisch Tag" ist Phase 2, weil das Ausnahmen erzeugt, die du dann erklären musst.

**3. Wizard-Platzierung**
Schritt 2 hat bereits NFO-Editor und Sammlungen. Ein Schalter "Kinder-Freigabe" passt inhaltlich dorthin. Die Vorbelegung muss sofort sichtbar sein, also schon in Schritt 2 und nicht erst nach Kategorie-Wahl in Schritt 4/5. Die Kategorie wird später nur als Vorschlag aus dem Tag abgeleitet. Ein eigener Schritt würde den Wizard verlängern, deshalb nicht.
*Risiko:* Schritt 2 wird voller. Ohne Sicht auf die Oberfläche kann ich nicht beurteilen, ob der Schalter dort übersehen wird (siehe Informationsbedarf).

**4. Serien-Hierarchie**
Das Tag gehört an die Serie (tvshow-Ebene), nicht an Staffeln. `season.nfo` fehlt oft, und das Entfernen von Season-Tags hat einen berichteten Emby-Cache-Edge. Staffeln bleiben im MVP außen vor. Offen ist, ob Episoden das Serien-Tag für die Benutzer-Whitelist erben (siehe Prüfhinweise). Falls nicht, muss es auf jede Episode, was den Umfang deutlich vergrößert.

**5. Kollektionen**
Kollektionen (Boxsets) sind eine Gruppierung, keine Freigabe. Ein BoxSet-Tag allein reicht laut Dossier nicht für enthaltene Medien. Deshalb: Tag wird auf Einzelmedien gesetzt. Eine Kollektion dient im Bulk nur als Auswahlhilfe ("Mitglieder vorschlagen"). Später kann eine Kollektion das Freigabe-Tag als Eingabe lesen, aber nicht schreiben.

**6. Sicherer Bestand-Bulk**
- Dry-Run zuerst: Liste mit Vorher/Nachher, Zähler, keine Schreibvorgänge.
- Bestätigung erst nach Ansicht der Liste.
- Schreiben über den vorhandenen Patch-/Backup-Mechanismus, damit du bei Fehlern zurückkommst.
- Manuell gesetzte Ausnahmen bleiben unangetastet (Herkunftsmarkierung je Medium: manuell oder Vorschlag).
- Wirkt erst nach Emby-Neueinlesen. Das muss im UI als Hinweis stehen.

## Table stakes vs. Ballast

**Table stakes (ohne sie wirkt es halbfertig):**
- Herkunftsschutz gegen Überschreiben manueller Ausnahmen
- Bulk-Dry-Run mit Vorher/Nachher
- Sofort sichtbare Vorbelegung im Wizard
- NFO als dauerhafte Spiegelung (überlebt Emby-Neuinstallation)
- Hinweis "Emby muss neu einlesen", solange kein Sync existiert

**Ballast (nicht im MVP):**
- Regex und komplexe Regeln
- KI-Klassifizierung
- Emby-Benutzerverwaltung (du setzt die Rechte in Emby selbst)
- Staffel-Ebene
- Kategorie-Automatik

**Optional, deine Entscheidung:** Emby-Sync (Tags per API direkt setzen). Vorteil: sofort wirksam. Nachteil: zusätzliche Schreibfläche, Fehlerbehandlung und Abhängigkeit von der Emby-Version. Empfehlung: Phase 2, erst nach stabilem NFO-Weg.

## Tag-2-Wartung (Einzelbetrieb)

- Ein festes Tag und eine Quelle je Medium (manuell/Vorschlag) sind leicht zu erklären. Das ist der wichtigste Wartungsvorteil.
- Der NFO-Weg ist diagnostizierbar: Du öffnest die Datei und siehst das Tag. Kein Terminal nötig.
- Größte Wartungsrisiken: Emby-Cache-Verhalten bei Entfernung und die Frage, ob Episoden erben. Beides vor dem Bau klären.
- Ein Emby-Sync würde bei jedem Emby-Update neu geprüft werden müssen. Das spricht für Phase 2.

## Bedien-Stolpersteine für den späteren Handtest

- Schalter in Schritt 2 wird leicht übersehen, wenn er in der NFO-Maske untergeht.
- Dry-Run-Liste muss Ausnahmen und Ablehnungen klar kennzeichnen, sonst wirkt sie fehlerhaft.
- Hinweis "Emby neu einlesen" muss sichtbar sein, sonst meldet der Nutzer einen Bug.

## Quick Wins

- Festes Tag mit NFO-Schreiben auf Einzelmedium (Film) als erster Schritt.
- Vorhandenes FSK-Bulk-Preview (`#modal-fsk-batch-preview`) als Vorlage für den Tag-Dry-Run nutzen, statt neue Oberfläche zu bauen.

## Entscheidungen für dich

1. **Festes Kinder-Tag statt allgemeines Tag-System?** Meine Empfehlung: ja. Trade-off: spätere Erweiterung nötig.
2. **Emby-Sync im MVP oder Phase 2?** Meine Empfehlung: Phase 2. Trade-off: bis dahin wirkt die Änderung erst nach manuellem Neueinlesen.

## Offene Fragen & Prüfhinweise für den Bauplan

- Prüfen, ob Emby-Episoden das Serien-Tag für Benutzer-Whitelist erben. Falls nicht, Umfang neu bewerten.
- Prüfen, wie die targeted Emby-Tag-API auf 4.9.5.0 genau reagiert, bevor Phase 2 geplant wird.
- Beim Bauplan darauf achten, dass Schreiben in NFO nur über den vorhandenen Backup-/Fingerprint-Weg läuft.
- Beim Bauplan darauf achten, dass die Kontrast-Anforderung (AA) für den neuen Schalter in allen 5 Themes gilt.

## Offener Informationsbedarf

- `[produktberater] benötigt: Bestätigung, ob deine Kinder-Accounts in Emby bereits mit Whitelist-Tags und FSK-Limit arbeiten.` Ohne das wäre unklar, ob das Freigabe-Tag überhaupt die gewünschte Wirkung hat. Das kann ich nicht aus dem Paket ableiten.
- `[produktberater] benötigt (optional): Screenshot von Film-Wizard Schritt 2 und Schritt 4, falls vorhanden.` Damit würde die Platzierungsempfehlung belastbarer. Das Paket enthält keinen Screenshot-Pfad.

---

<details>
<summary>Technische Details & Belege</summary>

- Grundlage: Faktenpaket und Dossier `docs/sessions/2026-12-26-kinder-tags-regeln-beratung/marktrecherche.md`. Keine Repo-Suche, keine Dateiänderungen, keine Web-Delegation.
- Gestützte Fakten: Whitelist und FSK wirken per UND; BoxSet-Tag reicht nicht für enthaltene Medien; `<tag>` in movie/tvshow/episode/season, `season.nfo` oft fehlend; Season-Tag-Entfernung mit berichtetem Emby-Cache-Edge.
- Stütze für Wizard-Platzierung: `film_wizard.js` (Schritt 2 NFO/Sammlungen, Schritt 4 NAS-Ziel), `series_wizard.js` (Schritt 2, Schritt 5).
- Stütze für Bestand-Bulk: `nfo_mutation.py` (Patch/Backup/Fingerprint), `#modal-fsk-batch-preview`.
- Nicht geprüft (bewusst): Emby-Vererbung für Episoden, Payload der Tag-API auf 4.9.5.0, Oberflächen-Screenshots.
</details>

## Kurzfassung

Das feste Kinder-Freigabe-Tag und der Verzicht auf Regeln bleiben richtig. Der Live-Test bestätigt, dass Emby-Kinderprofile genau mit solchen Whitelist-Tags arbeiten. Revidieren muss ich zwei Punkte: Die reine NFO-Lösung reicht für deinen bestehenden Bestand nicht, und der Emby-Sync rückt von Phase 2 in den MVP. Bestehende Titel brauchen die Emby-API als sofortigen Schreibweg. Die NFO wird dazu als dauerhafte Spiegelung ergänzt. Neuimporte können weiterhin nur über die NFO laufen.

## Was ich revidiere und warum

- **NFO-only → API als führender Weg für bestehende Titel (revidiert).** Default-Refresh und Media/Updated übernehmen eine neue NFO-Tag-Zeile nicht. FullRefresh setzt die NFO wieder aus der Datenbank zurück. Ohne API-Schreibweg wirkt die Änderung bei deinem Bestand also nicht.
- **Emby-Sync: Phase 2 → MVP (revidiert).** Die Tags/Add- und Tags/Delete-Endpunkte liefern 204, ändern nur die genannten Tags und sind im Live-Test rückgängig gemacht worden. Das ist ein belegter Rückweg. Der gehärtete Client existiert bereits. Der Mehraufwand ist also begrenzt.
- **Episoden-Vererbung: offen → weitgehend geklärt (revidiert).** Ein Tag auf der Serie macht Staffel und Folgen sichtbar. Offen bleibt nur, dass eine Folge mit höherem FSK trotzdem gesperrt bleibt. Das ist gewollt und passt zur UND-Logik.
- **Schritt-2-Schalter: bleibt, aber mit Auflage (teilweise revidiert).** Schritt 2 ist laut Paket schon dicht. Der Schalter muss deshalb als eigener Block gesetzt werden, nicht zwischen den Sammlungs-Chips. In Schritt 4/5 kommt nur eine Zeile "Kinder-Freigabe: ja/nein" in die Übersicht.
- **Kategorie und Freigabe: neu getrennt.** Ein Kinderfilm bleibt in der Kategorie "Filme". Die Freigabe ist ein Tag, keine NAS-Kategorie. Eine Kinder-Kategorie ist deshalb nicht nötig.
- **Festes Tag und keine Regeln: unverändert.** Die vorhandenen `match_tags`-Regeln sind TMDb-Schlagwörter für Sammlungsvorschläge. Sie dürfen nicht als Freigabe-Logik missbraucht werden.

## Entscheidungen für dich (Priorität)

1. **Bestand per API im MVP ja/nein?** Meine Empfehlung: ja, für Filme/Dokus und Serien über die Tags/Add-API auf dem bestehenden Item, zusätzlich NFO-Spiegelung. Trade-off: Der Schreibweg wird größer (Fehlerbehandlung, Emby-Erreichbarkeit). Ohne ihn bleibt der Bestand unverändert.
2. **Exakter Tag-Name:** Er muss identisch mit dem Eintrag in der Kinderprofil-Whitelist sein. Ich empfehle einen festen, kurzen Namen (z. B. "Kinder-Freigabe"). Die Entscheidung liegt bei dir. Eine spätere Umbenennung bricht die Whitelist.
3. **Serien im MVP oder später?** Meine Empfehlung: Serien im MVP, weil die Tag-Logik auf Serien-Ebene schon im Live-Test funktioniert. Trade-off: Die Serien-NFO wird bei Emby nicht aus der Datenbank überschrieben, was ich noch am Code prüfen muss (siehe unten).

## Code-Prüfhinweise für den späteren Bauplan

- Film-Library schreibt NFO bei API-Änderungen sofort mit. Die bytegenaue Fingerprint-Prüfung muss das aushalten, sonst meldet sie fälschlich Fremdänderungen. Reihenfolge von API-Schreiben und NFO-Patch prüfen.
- Serien-Library hat keinen NFO-Saver. Prüfen, ob ein FullRefresh das Tag über die Datenbank wieder entfernt, und ob ein TagService-Nachlauf nötig ist.
- Ein Tag-Name im Code muss exakt der Whitelist-Schreibweise entsprechen. Ein Test dafür ist einfach.
- Der Dry-Run für den Bestand läuft über den bestehenden FSK-Bulk-Dialog (Scope, Vorschau-Baum, Zusammenfassung). Ausnahmen, die manuell gesetzt wurden, dürfen nicht überschrieben werden.
- Alle Schritte müssen in allen fünf Themes den AA-Kontrast einhalten.

## Offener Informationsbedarf

Keine.

---

<details>
<summary>Technische Details & Belege</summary>

- Grundlage: Faktenpaket und Dossier. Keine Dateiänderungen, keine Repo- oder Web-Suche.
- Screenshots nicht erneut gelesen. Das Paket beschreibt Schritt 2 und Schritt 4 ausreichend für die Platzierungsentscheidung.
- Live-Befunde aus dem Test (Emby 4.9.5.0): Kinderprofil-Whitelist und FSK wirken per UND; höchstes Rating DE-12; unbewertete Titel blockiert; Serien-Tag macht Staffel/Folgen sichtbar; BoxSet-Tag allein reicht für Mitglieder nicht; Tags/Add und Tags/Delete liefern 204; Film-Library `MetadataSavers=['Nfo']`, Serien und Kollektionen `[]`.
- Default-Refresh und Media/Updated übernehmen NFO-Tags nicht; FullRefresh überschreibt aus der Datenbank.
- Nicht geprüft: Verhalten bei FullRefresh für Serien-Tags, Race zwischen API-Schreiben und NFO-Patch, Emby-Verhalten nach Neustart.
</details>
