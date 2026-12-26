# Synthese: Kinder-/Freigabe-Tags, Regel-Automatik, Wizard & Bulk-Pflege

## Executive Recommendation

1. **Empfehlung:** Das Vorhaben als enges Kinder-Freigabe-Werkzeug starten, nicht als allgemeines Tag- und Regelsystem. Tags bleiben ein technisches Mittel für Embys Whitelist; sie werden nicht mit NAS-Kategorien oder Sammlungen gleichgesetzt.
2. **Kurzbegründung:** Alex' Emby-Profil nutzt nachweislich Tag-Whitelist **und** FSK-Grenze. Emby 4.9.5.0 akzeptiert gezielte Tag-Änderungen, erhält dabei andere Tags und zeigt eine Serie schon mit einem Tag auf Serienebene samt Staffeln/Folgen an. Für bestehende Elemente ist der Emby-API-Weg nötig: NFO-only wird nicht übernommen und kann bei FullRefresh zurückgeschrieben werden.
3. **Wichtigster Trade-off:** Der sichere, schlanke Start verzichtet auf automatische Kategorie-/Sammlungsregeln und auf automatisches Entfernen. Das reduziert falsche Freigaben und manuelle Tag-Verluste, bedeutet aber mehr ausdrückliche Auswahl und verlangt einen ehrlichen Umgang mit teilweise fehlgeschlagenen Bulk-Läufen. Für Serien muss außerdem die fehlende NFO-Speicherung durch Emby bedacht werden.
4. **Alex-Entscheidung:** Soll der erste Ausbau genau diese eng begrenzte, add-only Kinderfreigabe umfassen (Einzel-Freigabe im Wizard plus bestätigter Bulk-Lauf für Bestand), oder soll Alex stattdessen bereits mit Kategorie-/Sammlungs-Automatik starten? Empfehlung: erstere Option.

## Kernaussagen je Rolle

### [produktberater]

- Empfiehlt weiterhin ein **festes Freigabe-Tag je Kinderprofil** statt eines allgemeinen Tag-Systems. Die Live-Konfiguration bestätigt den Anwendungsfall; `match_tags`/`add_match_tag` sind TMDb-Schlagwort-Matcher für Sammlungen und sollten nicht als Kindersicherungs-Regeln wiederverwendet werden.
- **Revidiert** die frühere Empfehlung „NFO-only, Emby-Sync später“: Für bestehende Einträge muss die Emby TagService-API im Kernumfang stehen. NFO-only scheitert an Default-Refresh/Media-Updated; FullRefresh überschreibt die Datei mit dem Emby-Datenbankstand.
- Neue Titel können vor dem ersten Emby-Index in der NFO getaggt werden. Bei bestehenden Filmen/Dokus schreibt Emby API-Tags wegen `MetadataSavers=['Nfo']` selbst in die NFO zurück. Bei Serien fehlt dieser Saver; eine zusätzliche, kontrollierte NFO-Spiegelung ist deshalb eine Haltbarkeitsfrage, keine bereits gelöste technische Einzelheit.
- Empfiehlt, Schritt 2 nicht weiter zu verdichten. Den expliziten Einzel-Freigabeschritt nahe Zielkategorie in Schritt 4/5 anbieten und dort den resultierenden Status in der Transferübersicht zeigen.
- Serien-Freigabe auf Serienebene reicht laut Live-Test. Keine Tags an Staffel, Folge oder BoxSet; eine höher bewertete Folge bleibt aufgrund der UND-Verknüpfung gesperrt.

### [scout]

- Sieht den Hauptnutzen nicht in einem Regel-Editor, sondern in der Frage **„Warum ist ein Titel trotz Tag nicht sichtbar?“**: Tag-Whitelist und FSK wirken als UND; nicht bewertete Medien sind blockiert. Ein Statushinweis zu fehlender/zu hoher FSK kann mehr helfen als weitere Regeln.
- Bestätigt die Trennung: NAS-Kategorie = Ablage, Sammlung = Präsentation, Kinder-Tag = Emby-Freigabe. Die Kategorie „Kinder“ ist heute nicht vorhanden und sollte keine technische Voraussetzung werden; ein Tag kann unabhängig vom Ablageort mehrere Profile/Anwendungsfälle bedienen.
- Für den Bestand schlägt er vor, das bestehende FSK-Stapeländerungs-Muster zu nutzen: Scope, Trockenlauf-Baum, Zähler und bewusste Anwendung; als Einstieg eine zusätzliche Werkzeug-Karte statt einer neuen komplexen Verwaltungsseite.
- Die vorhandene Preview-Ansicht belegt „aktualisiert / unverändert / Fehler“ als bekanntes Bedienmuster. Auf Kollektionsauswahl muss klar sein: Die Aktion setzt das Tag pro freizugebendem Mitglied, nicht nur auf das BoxSet.
- Scout möchte einen read-only Sichtbarkeits-Check weiterdenken. **Einschränkung:** Die App kann eine sichere Anzeige „in Emby sichtbar“ erst behaupten, wenn sie den tatsächlich angewendeten Emby-Profilzustand samt FSK-Grund zuverlässig abgleichen kann. Das ist für den ersten Bauplan als späterer Ausbau zu behandeln, nicht als bereits vorhandene Funktion.

### [grafiker]

- Hat die vier PII-freien Screenshots gesichtet und **revidiert** den ersten Hybridvorschlag mit interaktiven Tag-Chips in Schritt 2: Der Schritt ist sichtbar dicht (Metadatenfelder, Plot und Sammlungs-Chips/-Picker). Ein weiterer Eingabeblock dort würde Überladung und Doppelpflege riskieren.
- Bevorzugt: Freigabe/Tag im Film-Schritt 4 bzw. Serien-Schritt 5 **lesend und zusammengefasst** neben Zielkategorie/Transferübersicht darstellen; die eigentliche Einzel-/Bestandsbearbeitung in ein klar benanntes Werkzeug unter *Bibliothek → Werkzeuge* legen. Damit bleibt eine offene Produkt-UX-Frage, wie ein einzelner Neuimport ohne Automatik ausdrücklich freigegeben wird.
- Bulk-Dialog soll sich am vorhandenen `#modal-fsk-batch-preview` orientieren: Scope und Tag-Ziel, Vorschau-Baum mit Änderungen pro Titel, Summenzeile, getrennte Aktionen für Schließen, Vorschau berechnen und Anwenden. Bei BoxSet-Auswahl muss die Vorschau Mitgliedsmedien sichtbar machen.
- Status darf nicht nur durch Farbe codiert werden: Herkunft/Ergebnis als Textkennzeichnung, responsive Darstellung und Kontrastprüfung in allen fünf Themes. Ihre HTML-Konzepte verwenden System-Fonts, Inline-CSS und Unicode-Zeichen; sie sind Mockups, keine fertigen Komponenten.
- Ihre Mockups zeigen teilweise Regel-Tags und Entfernungen als Beispiel. Das ist **nicht** die MVP-Empfehlung: Im MVP keine Regel-Entfernung und keine freie allgemeine Tag-Bearbeitung. Es bleibt ein visueller Dissens zwischen „alle Tags mit Herkunft editierbar“ und der sichereren Einzweck-Freigabe.

### [advocatus]

- Die zentrale technische Gefahr bleibt **Tag-Eigentum**: `<tag>` ist ein Mehrfachfeld. Ein Ersetzen des ganzen Blocks könnte fremde NFO-Tags verlieren. NFO-Änderungen müssen additiv, deduplizierend und über die vorhandenen Schutzmechanismen erfolgen; kein Block-Clear.
- Live-Test hat die größte Serienunsicherheit entschärft: Ein Tag auf `tvshow` reicht für die normale Serien-/Staffel-/Folgensichtbarkeit; FSK 16 an einer Folge sperrt sie weiterhin. 120 Folgen bedeuten damit nicht 120 Tags/API-Aufrufe. `season.nfo` ist für diesen Anwendungsfall überflüssig und riskant (oft nicht vorhanden, Erstellungs-/Cache-Kanten); nicht anlegen oder verändern.
- Bestehende Titel: gezielte `Tags/Add`/`Tags/Delete`-API erhält andere Emby-Tags. Ein Add-only-MVP schützt manuelle/fremde Emby-Tags am besten. Sobald Entfernen oder Regel-Neuberechnung eingeführt wird, braucht es eine harte, pro Element belegte Ownership-/Provenienzgrundlage; ein generisches Tag kann nicht sicher als „vom Werkzeug“ erkannt werden.
- Serien bleiben ein eigener Haltbarkeitsfall: Emby speichert API-Änderungen bei Serien nicht in `tvshow.nfo`. API-Tag und NFO-Spiegel müssen bei einem späteren Neuaufbau zusammenpassen. Gleichzeitige API- und NFO-Schreibvorgänge, Offline-Unterbrechungen und Teil-Batches brauchen sichtbare Zustände, Read-back und ein idempotentes Wiederholen.
- **Korrektur eigener früherer Empfehlung:** NFO-first für Bestandsinhalte ist durch Live-Test widerlegt. API-first ist erforderlich. Keine formale Abnahme, sondern Risiko- und Beratungsbefund.

## Ergebnis des Welle-2-Stresstests

Die beiden Alternativen wurden dem [advocatus] anonymisiert als „Vorschlag A“ und „Vorschlag B“ vorgelegt, ohne Rollennamen oder frühere Autorenzuordnung.

### Vorschlag A — Explizite Freigabe ohne Regel-Automatik

Fester Tag je Kinderprofil; abschließende Statusanzeige im Wizard; bestätigter, add-only Bulk-Lauf; API für bestehende Elemente; NFO vor dem ersten Index bei Neuimporten; Serien ohne Staffel-/Folgen-Tags. Keine Kategorie-/Sammlungs-Automatik und keine automatische Entfernung.

- **Möglicher Bruch nach drei Monaten:** Der Freigabe-Tag driftet vom in Emby erlaubten Tag ab oder wird im letzten Wizard-Schritt übersehen. Wegen deny-by-default sind Titel dann unsichtbar, obwohl die Oberfläche eventuell „freigegeben“ vermittelt.
- **Frühe Warnzeichen:** Titel fehlen trotz Erfolgsmeldung; Serien-Tag und NFO stimmen nach Wiederherstellung nicht überein; kein Abgleich mit dem tatsächlichen Emby-Zustand.
- **Begrenzung:** Nach jedem API-Add den Tag am Emby-Element zurücklesen und erst dann Erfolg melden; FSK-unbekannt/zu hoch sichtbar warnen; bei Serien DB/NFO-Konsistenz und Wiederanlauf ausdrücklich prüfen. HTTP 204 allein ist kein Sichtbarkeitsbeleg.
- **Trade-off:** Weniger Gefahr falscher Freigaben oder fremder Tag-Verluste, aber mehr bewusste Pflege und spätere Erkennung von Drift, falls kein Abgleich hinzukommt.

### Vorschlag B — Begrenzte automatische Zuordnung plus Bestands-Synchronisierung

Kategorie-/Sammlungszuordnung zu Kind-Tags beim Intake und im Bestand, mit Herkunftsanzeige, Bulk-Preview, Ownership-Register für Entfernen und sichtbarem Offline-Wiederanlauf.

- **Möglicher Bruch nach drei Monaten:** Zuordnungen erteilen unerwartet Freigaben; bei Entfernen ist die Herkunft nicht sicher nachvollziehbar. Teilweise API-/NFO-Schreibvorgänge nach NAS-Ausfall hinterlassen gemischte Zustände. Eine Herkunftsnotiz im dichten Schritt 2 verhindert keine Überraschung zuverlässig.
- **Frühe Warnzeichen:** Unerwartet sichtbare Titel, manuelle Tags verschwinden, Serien-Tags fehlen nach Neuaufbau oder Kategorien-/Sammlungsänderungen erzeugen unerklärte Abweichungen.
- **Begrenzung:** Vor jedem Entfernen ein hartes Register pro Element/Tag plus bestätigter Ist-Abgleich; persistierter, idempotenter Fortschritt; unbekannte FSK-Werte nie automatisch freigeben. Diese Voraussetzungen sind selbst ein erheblicher zusätzlicher Funktionsumfang.
- **Trade-off:** Weniger manuelle Arbeit, aber deutlich mehr Regeln, Zustandsabgleich und Betriebsrisiko. Ohne die genannten Sicherungen droht die Radarr-Falle.

### Vergleichende Schlussfolgerung

[advocatus] empfiehlt **Vorschlag A als Ausgangsbasis**. Im Sicherheitskontext ist ein fehlender Titel (zu wenig sichtbar) in der Regel weniger gravierend als eine ungewollte Freigabe oder das Löschen fremder manueller Tags. A-spezifische Drift lässt sich mit Read-back und klaren Statushinweisen begrenzen; B verlangt schon im ersten Ausbau Ownership- und Resume-Mechanismen. Die Serien-NFO-Durability bleibt auch bei A ein echter Prüfpunkt und darf nicht als gelöst gelten.

## Einigkeit, Dissens und verworfene Alternativen

### Einigkeit

- Kinder-Freigabe ist der konkrete Kern; allgemeine freie Tags/Regelbäume, Regex, KI-Einstufung und ein Emby-Benutzer-Manager sind für den MVP unnötig.
- Emby-Gate ist **Tag UND FSK**. Unrated ist blockiert. Das Werkzeug darf daher nicht versprechen, dass ein gesetztes Tag allein Sichtbarkeit garantiert.
- API-Tag-Änderungen müssen gezielt/additiv sein. Fremde Tags dürfen nicht ersetzt werden. NFO-only für bestehende Elemente ist widerlegt.
- Für Serien reicht das Serien-Tag im getesteten Profil. Staffel-/Folgen-Tags und `season.nfo` werden nicht benötigt; BoxSet-Tag ersetzt keine Member-Tags.
- Bulk braucht Trockenlauf, Titel-/Mitgliedervorschau und sichtbare Ergebnisse; nie stillschweigend Änderungen anwenden.

### Dissens und verworfene Alternativen

- **Allgemeines Tag-/Regelsystem vs. Freigabe-Funktion:** [scout] und [produktberater] empfehlen enges Freigabe-Modell; grafische Mockups zeigen teils mehrere allgemeine Tags und Regelherkünfte. Diese generische Variante wird für den MVP verworfen: Sie erhöht Namens-/Whitelist-Drift und macht die Pflege für die Familie unklar.
- **Wizard Schritt 2 vs. Schritt 4/5:** Die frühe Hybrid-Idee (interaktive Chips in Schritt 2) wird nach Screenshot-Prüfung von [grafiker] zurückgenommen. Schritt 2 ist bereits dicht. [grafiker] möchte die finale Anzeige ebenfalls rein lesend; [produktberater] spricht für eine explizite Einzel-Freigabe im Wizard. Synthese-Empfehlung: kein freier Tag-Editor, sondern höchstens ein klarer Ein-/Aus-Schalter in Schritt 4/5 direkt bei der Zielkategorie, mit resultierendem Status daneben. Damit gibt es keine automatische Freigabe und keinen Extra-Schritt. Bulk bleibt im Werkzeug-Dialog.
- **Automatisches Entfernen vs. Add-only:** [advocatus] erläutert, dass gezieltes Entfernen bei eindeutig registriertem Werkzeug-Eigentum prinzipiell sicherer wäre als Block-Ersetzen. Für den MVP bleibt es trotzdem ausgeschlossen: ein Ownership-Register und sichere Wiederaufnahme sind heute nicht vorhanden. Keine Regel darf manuelle Ausnahmen simulieren oder stillschweigend überschreiben.
- **Regeln nach Kategorie/Sammlung vs. keine Automatik:** [scout] sieht eine spätere Zuordnung als mögliche Abkürzung; [produktberater] lehnt sie für den Start ab. Empfehlung: keine Dauer-Automatik im MVP. `sync_categories` ordnet Ablageorte zu, Sammlungen gruppieren Inhalte; beide dürfen nicht unbemerkt Freigabe erteilen.
- **NFO-Durability bei Serien:** API-first ist Konsens; bei Serien fehlt jedoch Embys NFO-Saver. [advocatus] weist zugleich auf die Gefahr zweier auseinanderlaufender Zustände hin. Deshalb ist ein zusätzlicher NFO-Schreibpfad für bestehende Serien nicht automatisch „sicher“: Reihenfolge, Wiederanlauf und DB/NFO-Abgleich müssen vor dem Bau festgelegt werden. Neuimporte vor dem ersten Emby-Index können die NFO direkt erhalten.
- **Sichtbarkeits-Check als MVP:** [scout] möchte ihn früh, weil FSK-leer/FSK-zu-hoch die häufigste Ursache für Unsichtbarkeit sein kann. Die übrigen Empfehlungen zeigen, dass Tag-Status nicht mit tatsächlicher Benutzer-Sichtbarkeit gleichgesetzt werden darf. Ohne nachgewiesenen Abgleich gegen Emby ist ein berechnetes „sichtbar“ kein belastbarer Status; zunächst nur Tag-API-Read-back plus verständlicher FSK-Hinweis, vollständiger Profil-Check später.

## Konkreter Ausbau-Zuschnitt

### MVP — explizite, eng begrenzte Kinderfreigabe

1. **Freigabe-Tag:** Ein exakt mit Embys Whitelist abgestimmtes Tag je Kinderprofil; keine freie Tag-Sammlung und keine neue Kinder-NAS-Kategorie als Voraussetzung. Der konkrete Tag-Name muss konfigurierbar bzw. nachvollziehbar an Embys realen Namen gekoppelt sein; niemals einen anonymisierten Beispielnamen hart annehmen.
2. **Wizard:** Keine neue Wizard-Stufe und kein interaktiver Tag-Block in Schritt 2. Empfehlung als Kompromiss: In Film-Schritt 4 / Serien-Schritt 5 einen einzelnen, ausdrücklich zu bestätigenden Freigabe-Schalter nahe der NAS-Zielkategorie anbieten und den daraus entstehenden Tag-/FSK-Status in der Zusammenfassung zeigen. Keine automatische Freigabe per Kategorie. FSK unbekannt oder oberhalb der Kindergrenze sichtbar erklären; das Tag muss vor dem ersten Emby-Index für Neuimporte vorliegen.
3. **Bestand:** Bestätigter Trockenlauf im vorhandenen FSK-Bulk-Preview-Muster. Scope und betroffene Titel/Mitglieder, bereits vorhanden/unverändert, geplantes Add und Fehler pro Titel anzeigen. Nur additiv; keine Entfernungsoption. Bestehende Einträge mit `Tags/Add` bearbeiten und das Ergebnis durch Read-back prüfen. Andere Emby-Tags bleiben unberührt.
4. **NFO und Emby:** Neuimporte können vor Erstindex in `movie.nfo` bzw. `tvshow.nfo` markiert werden. Bei bestehenden Filmen/Dokus ist Emby-Saver vorhanden. Für bestehende Serien braucht es API-first und eine gesondert abgesicherte Durability-Entscheidung, da Emby `tvshow.nfo` nicht speichert. `season.nfo`, Episoden-Tagging und BoxSet-Tagging nicht anfassen.
5. **Abbruch/Offline:** Fehler oder NAS-/Emby-Ausfall sichtbar pro Titel melden; keinen Erfolg für nicht bestätigte Items behaupten. Wiederholbarkeit muss vor Umsetzung über Read-before-add/Read-after-add und Teil-Lauf-Verhalten geprüft werden. Keine automatische Entfernung und kein stilles Queue-Versprechen.
6. **Bedienort:** Zusätzliche Werkzeug-Karte unter Bibliothek → Werkzeuge; vorhandener Dialog für Bulk-Preview. Die Serien-/Filmäbersicht im Wizard enthält nur den einzelnen Freigabe-Schalter und dessen Status; sie erklärt, dass Tag und FSK gemeinsam gelten.

### Spätere Ausbaustufen — erst nach nachgewiesenem Bedarf

- Kategorie-/Sammlungs-Zuordnungen als Vorschläge oder bestätigte Regeln; automatische Freigabe erst nach Tests auf unerwarteten Treffern und mit klarer Herkunft.
- Persistente Bulk-Laufhistorie, Resume/Retry und später Undo. Entfernen nur mit pro Element nachweisbarer Ownership; niemals fremde oder manuelle Tags löschen.
- Read-only „Was sieht das Kinderprofil?“-Abgleich mit tatsächlichen Emby-Regeln, FSK je Film/Folge und fehlenden Metadaten. Nicht aus einem bloßen Tag-Read-back ableiten.
- Robuste Synchronisierung des Serien-API-Tags in `tvshow.nfo` und bei Wiederherstellung/DB-Neuaufbau. Kein `season.nfo`-Skelett anlegen.
- Zusätzliche Altersstufen oder ein allgemeines Tag-System nur, wenn Alex einen konkreten weiteren Anwendungsfall benennt. Keine neuen Bibliotheken voraussetzen.

## Offene Fragen & Prüfhinweise für den Bauplan

### (a) Richtungs- & Produktentscheidungen für Alex

1. **Scope:** Kinderfreigabe als einziges Produktziel oder ein allgemeines Tag-System? **Empfehlung:** zunächst Kinderfreigabe. **Trade-off:** andere Tag-Zwecke bleiben außerhalb des MVP. **Entscheidung:** Soll der Bauplan ausschließlich Emby-Kinderfreigaben abdecken?
2. **Automatik:** Kategorie-/Sammlungs-Regeln jetzt oder ausdrücklich später? **Empfehlung:** keine automatische Freigabe im MVP; explizite Auswahl und bestätigter Bulk-Add. **Trade-off:** mehr Handarbeit, dafür keine überraschenden Freigaben. **Entscheidung:** Ist dieser manuelle/add-only Start der gewünschte Umfang?
3. **Bestands- und Serienumfang:** API-basierter Bulk für bestehende Filme und Serien plus Neuimport-Unterstützung? **Empfehlung:** ja, aber nur mit Read-back, sichtbaren Teilfehlern und vorab geklärter Serien-NFO-Durability. **Trade-off:** API/NFO-Konsistenz macht den Serienpfad aufwendiger. **Entscheidung:** Soll Serienunterstützung im ersten Ausbau bleiben, wenn die Haltbarkeit auf Platte separat gelöst und getestet werden muss?
4. **Tag-Namen:** Ein Tag pro Kinderprofil muss exakt Embys Whitelist entsprechen. **Empfehlung:** vorhandene Profilnamen als Quelle verwenden bzw. ausdrücklich pro Profil konfigurieren; keine freie, unvalidierte Tag-Eingabe im Wizard. **Trade-off:** Umbenennungen müssen synchron nachgezogen werden. **Entscheidung:** Soll der erste Bauplan einen festen Tag-Namen pro Profil oder eine kleine Konfiguration vorsehen?

### (b) Code- & Live-Prüfaufträge für den Host-Agenten

- Im echten Code den tatsächlichen Flow für neue Film-/Serienimporte, `nfo_mutation.py`-Tag-Patching und den Zeitpunkt des ersten Emby-Index abgleichen. Nur neue NFOs vor Erstindex als NFO-first behandeln.
- `emby_client.py`/`emby_connector.py` auf Einzelelement-TagService-Aufruf, Response-/Read-back, Timeout, Fehlerdarstellung, Rate-/Retry-Verhalten und vorhandene Queue-Muster prüfen. Ein HTTP 204 ist nicht mit erfolgreicher Profil-Sichtbarkeit gleichzusetzen.
- Für bestehende Filme/Dokus prüfen, ob API-Tag-Add von Embys NFO-Saver zuverlässig und ohne Konflikt mit `assert_nfo_fingerprint` persistiert wird. Für Serien eine Reihenfolge und Wiederanlaufstrategie für API-DB-Tag plus additive NFO-Durability festlegen; besonders FullRefresh, Bibliotheks-Neuaufbau und Teilabbruch prüfen. Keine doppelte Schreibquelle ohne Abgleich.
- Prüfen, wie der aktuelle FSK-Stapeländerungs-Dialog Scope/Dateien tatsächlich ermittelt und schreibt; sein UI-Muster ist wiederverwendbar, aber seine Implementierung darf nicht ungeprüft als sichere Emby-Bulk-Logik übernommen werden.
- Bei Sammlungs-Scope die Vorschau auf Mitgliedsmedien beziehen und pro Member Tag-Änderungen zeigen; BoxSet selbst nicht als Ersatz markieren. Serienvorschau muss verdeutlichen, dass der Tag am Serien-Item sitzt und FSK pro Episode weiter gilt.
- Abbruch-/Offline-Test mit mehreren Items: Teilfehler müssen sichtbar sein, erfolgreich bestätigte Items dürfen bei Wiederholung nicht dupliziert werden, nicht bestätigte Items dürfen nicht als fertig gelten. Keine dauerhafte Retry-Queue behaupten, falls sie nicht implementiert ist.
- Kontrast/Statussemantik und Tastatur-/Screenreader-Bedienung über alle fünf Themes sowie schmale Ansichten prüfen. Herkunft/Status darf nicht nur Farbe vermitteln.
- Keine unbestätigten Pfade, `Erlaubte Dateien`, Testzuschnitte oder Emby-Verhalten aus dieser Beratung übernehmen; sie gehören in den späteren technischen Bauplan nach Prüfung am Code.

## Lizenz- & Referenzhinweis

- **Neue Abhängigkeiten: 0.** Für den empfohlenen MVP wird keine Drittanbieter-Bibliothek, kein fremder Code, Asset, Icon, Font oder Screenshot zur Übernahme vorgeschlagen. Die bereitgestellten UI-Screenshots sind synthetische, PII-freie Ansichten der eigenen Anwendung und dienen ausschließlich der internen Layout-Beratung.
- Als reine Muster-Inspiration wurden im Dossier Paperless-ngx (Trennung von Intake und Bestand), Radarr/Sonarr (bequeme Zuordnung als Gegenbeispiel zur gefährlichen automatischen Entfernung), tinyMediaManager (Add/Replace/Remove als unterscheidbare Bulk-Aktionen), Plex Smart Collections/Kometa (Gruppendenken) sowie das eigene FSK-Bulk-Dialogmuster genannt. Es wird kein Code, Asset oder Design kopiert; bei späterer konkreter Übernahme eines Drittanbieter-Bestandteils wären Quelle, Lizenz und erlaubte Nutzung gesondert zu prüfen.
- Die grafischen Konzepte verwenden System-Fonts und Inline-CSS; kein externes Asset oder Icon-Paket ist vorgeschlagen. Die in einer früheren Ideenliste erwähnten Bibliotheken sind für diesen MVP nicht vorgesehen und nicht Teil einer Abhängigkeitsentscheidung.

## Abschließende Executive Recommendation

**Empfehlung:** Mit einer eng gefassten, add-only Kinderfreigabe starten: freigegebene Items über die gezielte Emby-API markieren, bei Neuimporten das Tag vor dem Erstindex in die NFO schreiben und Bestandsänderungen erst nach Trockenlauf anwenden. **Warum:** Der echte Emby-Test bestätigt Tag-Whitelist + FSK als Schutzkette, Serienvererbung und den gezielten Erhalt fremder Tags; er widerlegt zugleich NFO-only für bestehende Einträge. **Trade-off:** Kategorie-/Sammlungsregeln und automatisches Entfernen bleiben draußen, und Serien-Datenhaltbarkeit benötigt besondere Prüfung. **Alex-Entscheidung:** Soll der Bauplan diese manuelle, nachvollziehbare Kinderfreigabe als MVP-Grundlage nehmen und allgemeine Tag-Automatik auf später verschieben?
