# Gesamtsynthese — Geführter Serien- & Doku-Serien-Assistent

## Executive Recommendation

**Empfehlung:** Den neuen Serien- und Doku-Serien-Assistenten als separates Wizard-Modul mit fünf klaren Schritten planen; erkannte Bestandsserien dürfen mit einem sichtbaren Banner direkt zur Folgen-Zuordnung springen. Vor der größeren Wizard-Umsetzung sollte die bestätigte fernsehserien.de-SSRF-Lücke als Sicherheitsblocker zuerst geschlossen werden. Alex hat die wesentlichen Produktentscheidungen bereits getroffen: Bestandsdaten standardmäßig behalten, gezielte Änderungen sichtbar anwenden, TVDB-/TMDb-TV-Links nur parsen, Multi-Backdrops/WebP gezielt unterstützen und fehlende Folgenbilder automatisch erzeugen.

**Wichtigster Trade-off:** Fünf Schritte und ein eigener Transfervertrag kosten mehr Planungs- und Prüfaufwand, halten aber Episodenzuordnung, Artwork und riskante Bestandsänderungen auseinander. Die schnellste Alltagsroute bleibt trotzdem kurz, weil bekannte Serien direkt zur Zuordnung gelangen. **Noch offen ist nur die UX-Richtungswahl 4 vs. 5 Schritte**; Empfehlung ist fünf, mit Staffelwahl als klar erkennbarem Teil der Zuordnung.

## Kernthesen je Rolle

### [produktberater]

- Alex' Angabe, dass Staffel-2+-Fälle regelmäßig vorkommen, reicht für die Produktentscheidung: Der Schnellweg gehört in den Hauptpfad; eine genaue Nutzungsquote ist dafür nicht nötig.
- Empfohlen wird ein **sichtbarer** Schnellweg für erkannte Serien/Profile: „Serie erkannt: … · Staffel X · [Ändern]“. Er darf die erratene Staffel nicht unbemerkt übernehmen und muss Rücksprung zu Suche/Metadaten ermöglichen.
- Doku-Serien benötigen laut Alex keine eigenen Pflichtfelder. Ein gemeinsamer Assistent mit Modus `Serie | Doku-Serie` ist daher schlanker als zwei getrennte Flows; Modus und Kategorie müssen aber Zielordner und Erkennung bestimmen.
- [produktberater] bevorzugt **fünf Schritte**: Quelle/Serie, Serieninfos, Folgen, Artwork, Übersicht. Der Artwork-Schritt bleibt wegen Bestandsbildern, gezielten Änderungen und bis zu zehn Backdrops eigenständig.
- Die automatische Erzeugung fehlender Episoden-Thumbnails ist eine sinnvolle Worker-Funktion, aber kein manueller UI-Auswahlfluss. Risiko: Zeitpunkt/Frame kann ungeeignet sein; Erzeugung muss vor Konvertierung und vor Löschen des Originals erfolgen. Ein vorhandenes NAS-Thumbnail darf nicht still ersetzt werden.
- Die bestätigte SSRF-Lücke sollte vor dem großen Wizard-Schnitt geschlossen werden. Der Gesamtumfang ist zu groß für einen ungeteilten ersten Umsetzungsschritt.

### [grafiker]

- Die Screenshots stützen den Bedarf an kompakteren Folgenzeilen: Im Desktopbild sind Folgen als hohe Cards gestapelt; bei 25 Folgen wäre das eine lange Scrollstrecke. Empfohlen werden kompakte, responsive Zeilen mit Datei-Ende, Ziel-Episode, textualisiertem Status und nur bei Bedarf aufklappbaren Details.
- [grafiker] empfiehlt **fünf Interaktionsschritte**, mit Serie finden und Staffel auswählen als unterscheidbaren Arbeitsschritten; der bekannte Serien-Schnellweg überspringt beides und landet bei der Folgenmatrix. Das weicht in der Aufteilung von der [produktberater]-Fassung ab, nicht im Wunsch nach fünf klaren Schritten.
- Empfehlung für den Kopfbereich: gleichwertiger Segment-Umschalter `Serie | Doku-Serie`; der Ausweg zu Film/Einzeldoku bleibt eine getrennte Aktion. Bei Gruppen muss er den gesamten Gruppenkontext erhalten; ein einzelnes Projekt darf nicht fälschlich als vollständige Seriengruppe behandelt werden.
- Bestand: Der Screenshot zeigt einen kleinen amberfarbenen Duplikat-Chip und Dateinamen, deren wichtiges Ende umbrechen kann. Duplikatstatus braucht deshalb mehr visuelles Gewicht und stets Text plus Symbol; lange Namen müssen ihr Staffel-/Episoden-Ende sichtbar halten. Der Status öffnet den bestehenden Vergleichs-/Upgrade-Weg.
- Vorschlag für eine Folge (Pseudomarkup, nur als Strukturidee; keine bestehenden Klassen vorausgesetzt):

  ```html
  <div class="episode-row">
    <span class="episode-file">…S02E05.mkv</span>
    <label>Ziel-Folge <input aria-label="Ziel-Folge" value="S02E05"></label>
    <button aria-label="NAS-Duplikatdetails">Bereits auf NAS</button>
    <label><input type="checkbox"> Überspringen</label>
    <details><summary>Folgendetails</summary><!-- NFO-Overrides --></details>
  </div>
  ```

- [grafiker] favorisiert ein editierbares Textfeld mit Vorschlag; als Gegenoption bleibt ein beschränkter Dropdown-/Suchfilter. Für Verlässlichkeit sollte freies Tippen nicht ungeprüft eine beliebige Episodennummer erzeugen: bevorzugt wird eine durchsuchbare Auswahl kanonischer Folgen mit sichtbarer Eingabe und Validierung.
- Die Folgen-Thumbnail-Generierung bleibt im Hintergrund. In der Übersicht genügt eine verständliche Zusammenfassung wie „X vorhanden · Y werden generiert“; kein manuelles Bildfeld pro Folge.
- Die Übersicht sollte knapp zeigen, was **behalten** und was **aktualisiert** wird, am besten mit Alt→Neu nur für tatsächlich geänderte Felder/Rollen. Keine vollständige NFO als Diff-Wand.
- Screenshot-Einschränkung: [grafiker] konnte die Bilder in seiner Umgebung nicht selbst öffnen. Die UI-Einschätzung beruht daher auf den anderen Rollen und dem Faktenpaket, nicht auf eigener Sichtprüfung.

### [advocatus]

- Die fernsehserien.de-SSRF-Fläche ist laut gezielter Verifikation bestätigt: rohe URL nach Substring-Prüfung, danach ungeprüfter Abruf in `get_fernsehserien_episodes`. Die Mediathek-Auflösung nutzt demgegenüber bereits Domain-Allowlist, globale-IP-Prüfung, Redirect-Revalidierung, IP-Pinning sowie Größen- und Zeitlimits.
- [advocatus] nimmt den früheren Einwand gegen TMDb-TV-/TVDB-Direktlinks zurück, weil Alex die sichere Variante festgelegt hat: Nutzer-URL ausschließlich mit `urllib.parse` in ID/Slug umwandeln; Requests danach nur an fest konfigurierte offizielle API-Hosts. Für fernsehserien.de: exakte Host-Allowlist, kanonischer Slug und bestehender Safe-Fetcher, keine direkte `fetch_html_with_retry`-Weitergabe der URL.
- Bestandsvertrag: Vorhandene Stamm-NFO und Artwork bleiben standardmäßig erhalten. Nur erkennbar geänderte Felder bzw. aktiv neu gewählte Bildrollen werden gezielt aktualisiert; nicht angefasste Dateien müssen in der Übersicht sichtbar als unverändert erscheinen. Sammlungs-/`mw_data`-Verhalten und die konkrete Feldabgrenzung müssen am Code festgelegt werden.
- Multi-Backdrops und WebP sind durch Alex ausdrücklich in den Umfang aufgenommen. Löschen/Bereinigen vorhandener `fanart-1..9`-/`backdrop-1..9`-Varianten ist nur bei aktivem Backdrop-Override zulässig. Kopieren, NFO-Patch und Bereinigung müssen so geplant werden, dass Fehler und Wiederholungen keinen halbfertigen Bestand hinterlassen.
- Die automatischen Episoden-Thumbnails sind eine **Scope-Erweiterung** gegenüber der ursprünglichen Ausklammerung manueller Thumbnail-Auswahl. [advocatus] empfiehlt, ausschließlich den bereits begrenzten `#108`-ffmpeg-Mechanismus wiederzuverwenden, den bekannten `thumb`-Rückgabewert-Bug zu beheben und einen fehlgeschlagenen/abgebrochenen Lauf nicht als fertiges Thumbnail auszugeben. Der Host muss die tatsächliche Verarbeitungsreihenfolge prüfen; hier werden keine neuen ffmpeg-Flags oder Pfade vorausgesetzt.
- Race-/Pfadrisiken bleiben eigenständige Prüfaufträge: `activeSeriesGroupFiles` ist globaler Zustand, Gruppen setzen `currentProject=""`; Suche und Episodenabrufe brauchen Abbruch-/Sequenzschutz, Gruppenwechsel müssen veraltete Antworten und Dateilisten verwerfen. Gruppendateien und `nas_show_folder` müssen serverseitig gegen erlaubte Roots/Segmente geprüft werden; der `#108`-Staged-Fallback braucht einen expliziten Gruppenkontext statt eines aus `currentProject` abgeleiteten Pfads.
- Der frühere Dissens gegen Multi-Backdrops ist durch Alex' Entscheidung erledigt. [advocatus] sieht den Umfang dennoch als Anlass, die Arbeit in überprüfbare Etappen zu schneiden, statt SSRF, Wizard, Transfervertrag, Backdrops/WebP und Thumbnails ungetrennt zu bündeln.

## Konsens und Dissens

### Konsens

- Ein gemeinsamer, eigenständiger Serien-Wizard ist wartbarer als weiteres Aufblähen von `film_wizard.js`; vorhandene Helfer wie `nfo_editor.js`, `collections_ui.js` und `preview_render.js` sollen wiederverwendet werden, wo ihre Schnittstellen passen.
- Bestandsserien sind ein regelmäßiger Alltagsfall. Der Schnellweg muss sichtbar sein, seine erkannte Serie/Staffel benennen und Änderungen jederzeit zugänglich lassen.
- Episoden brauchen eine kompakte, scannbare Zuordnung mit Dateiname (wichtiges Ende sichtbar), editierbarem Ziel, überspringbarer Zeile und textlichem Duplikatstatus. Detail-NFO bleibt eingeklappt. Keine `window.alert()`-Fehlerdialoge.
- Vorhandene Stamm-NFO und Bilder bleiben Default; gezielte Änderungen und der daraus folgende Transfer müssen in der Übersicht vor dem Start verständlich sein.
- URL-Eingaben dürfen keine beliebigen externen Abrufe auslösen. Die bestätigte fernsehserien.de-Lücke muss über den vorhandenen gehärteten Pfad geschlossen werden; TMDb-/TVDB-Direktlinks bleiben parse-only.
- Neuer Drittanbieter-Code, neue Bibliotheken oder kopierte Referenz-Assets sind nicht erforderlich.

### Expliziter Dissens / verworfene Alternativen

1. **Vier oder fünf Schritte:** [grafiker] befürwortet fünf Schritte und weist darauf hin, dass Staffelwahl im Ist-UI ein eigener Interaktionspunkt ist; [produktberater] ebenfalls fünf, mit Serieninfos/Staffel im mittleren Fluss; die frühere grafische Alternative war vier Schritte, indem Serienerkennung/Staffel/Folgen enger zusammenrücken. Empfehlung dieser Synthese: **fünf sichtbare Schritte**, damit Artwork und die „behalten vs. aktualisiert“-Übersicht nicht in der Folgenmatrix verschwinden. Staffelwahl kann als eigener, klar benannter Teil der Folgen-Zuordnung erscheinen, ohne einen sechsten Schritt zu erzwingen. Schnellweg: erkannte Serie und Staffel sichtbar bestätigen, dann direkt zur Matrix.
2. **Episodenziel als Freitext oder Auswahl:** [grafiker] favorisiert ein Textfeld mit Auto-Vorschlag; eine Auswahl/Dropdown ist stärker gegen ungültige Zuordnungen abgesichert und passt zur strukturierten Episodenliste. Empfehlung: durchsuchbare, kanonische Episodenauswahl, die Tastatureingabe als Filter akzeptiert, aber keine ungültige freie Zuordnung still übernimmt.
3. **Direktlinks und Multi-Backdrops:** [advocatus] hatte zunächst TMDb-TV-/TVDB-Links und Multi-Backdrop-Bereinigung zurückgestellt; Alex hat beides mit Sicherheits-/Override-Grenzen ausdrücklich freigegeben. Der frühere Einwand ist dokumentiert, aber als Entscheidung überholt, nicht weiter offen.

## Quellen, Referenzen & Lizenzen

- `docs/sessions/2026-12-21-serien-assistent-93/marktrecherche.md`: Sonarr (kompakte Zuordnungszeilen), tinyMediaManager (Bestandsschutz), Emby/Jellyfin (Provider- und Artwork-Muster), FileBot (Schnellweg) sowie Web-Accessibility-/Responsive-Muster. Das sind ausschließlich Inspirations- und Strukturreferenzen, keine Kopiervorlagen. Mobbin war laut Dossier wegen Tarif-Sperre nicht verfügbar; keine Drittanbieter-Screenshots wurden übernommen.
- `docs/frontend-trust-redesign-audit.md`: verbindliche Projekt-Referenz „Boring trust vor wow UI“, matte Flächen, Haarlinien, Monospace-Dateinamen/-Pfade, textliche Statusanzeigen und klare Folgen vor riskanten Aktionen. `docs/designsprache.md` und `docs/ABLAUFPLAN.md` sind im Projekt nicht vorhanden.
- Es werden keine neuen Bibliotheken, Fonts, Icons, Screenshots oder Designs vorgeschlagen. Bestehende Inline-Lucide-SVGs sind laut Dossier ISC-lizenziert; eine Wiederverwendung ist auf vorhandene Assets beschränkt und bleibt mit Quelle/Lizenz zu dokumentieren. Externe TMDb-/TVDB-/Mediathek-Bilder dürfen nur im Rahmen der jeweiligen Anbieterbedingungen genutzt werden; konkrete Attribution, Lizenz und erlaubte Nutzung müssen vor einer Umsetzung am echten Integrationspfad geprüft werden. Unklare Rechte sind ein Freigabeblocker.

## Offene Fragen & Prüfhinweise für den Bauplan

### (a) Richtungs- & Entscheidungsfragen an Alex

1. **Empfehlung: fünf klar benannte Schritte** mit einem eigenen Artwork-Schritt und einer nicht überspringbaren Übersicht vor dem Start; der Schnellweg bekannter Serien springt sichtbar zur Folgenmatrix. Trade-off: ein zusätzlicher Navigationsschritt, aber weniger Vermischung von Zuordnung, Bildwahl und riskanten Bestandsänderungen. **Entscheidung:** Soll der Assistent die fünf Schritte explizit als eigene Schrittleiste zeigen, oder bevorzugst du vier Schritte mit Artwork/Übersicht enger gebündelt? Alex' allgemeine Zustimmung zu Empfehlungen löst den konkreten Dissens zwischen den Rollen nicht eindeutig auf.

### (b) Prüf- & Achtungs-Aufträge für den Host-Agenten am echten Code

- **Sicherheitsblocker zuerst:** Die bestätigte fernsehserien.de-SSRF-Lücke vor dem größeren Wizard-Umfang schließen und unabhängig prüfen. Alle Caller von `get_fernsehserien_episodes` nachvollziehen; sicherstellen, dass keine nutzerbeeinflussbare URL ungeprüft an `fetch_html_with_retry`/`urlopen` gelangt. Hostnamen exakt prüfen, Slugs kanonisieren und den bestehenden Safe-Fetcher samt Redirect-Revalidierung/IP-Pinning wiederverwenden. TMDb-TV-/TVDB-URLs nur zu ID/Slug parsen und danach ausschließlich feste offizielle API-Hosts verwenden.
- Den Bestandsvertrag im NFO-/Transfer-Code präzisieren: exakte Stammfeld- und verwaltete-Felder-Liste; nur aktiv geänderte Felder patchen; `mw_data`/`set`-Sammlungen nicht unbeabsichtigt überschreiben. Vorhandene, nicht angefasste NFO-/Bilddateien in der Vorschau als „bleibt unverändert“ ausweisen.
- `fanart-1..9`/`backdrop-1..9` und WebP anhand der tatsächlichen Artwork-Validierung, Benennung und Zielserver-Konventionen prüfen. Bereinigung ausschließlich beim expliziten Backdrop-Override; sicherstellen, dass bestehende Alternativen im Default-Fall erhalten bleiben. Transfer von Kopie, NFO-Patch und gezieltem Cleanup auf Fehler-/Retry-Verhalten prüfen; keine halbfertigen oder überraschend gelöschten Bestände.
- Automatische Episoden-Thumbs gegen den tatsächlichen `#108`-Worker-Ablauf prüfen: bestehenden begrenzten ffmpeg-Pfad wiederverwenden, Ausgabepfad serverseitig aus der Folge ableiten, temporäre/abgebrochene Ausgaben nicht als fertiges Bild hinterlassen und bestehende NAS-Thumbs schützen. Sicherstellen, dass die Quelle vor Thumbnail-Erzeugung nicht konvertiert/gelöscht wird. Den berichteten `thumb`-Rückgabewert-Bug für TMDb-Folgen ohne `still_path` nachverfolgen und im passenden Schritt beheben. In der Übersicht Erfolg/Fehlschlag nachvollziehbar darstellen, ohne pro Folge eine manuelle Auswahl zu verlangen.
- Race- und Kontextschutz prüfen: Suche/Episoden-Abrufe mit Sequenz-/Abbruchschutz; Gruppenwechsel, Einzelprojekt und Wechsel zu Film/Doku müssen veraltete Antworten und `activeSeriesGroupFiles` verwerfen. Gruppen-`files[]`, `nas_show_folder` und alle daraus abgeleiteten Pfade serverseitig auf erlaubte Roots/Segmente begrenzen und Symlink-/TOCTOU-Grenzen am tatsächlichen Code prüfen.
- Den `#108`-Staged-Fallback ausdrücklich für Gruppen ohne `currentProject` prüfen; Gruppen dürfen nicht versehentlich als „kein Projekt“ behandelt werden oder Pfade aus einem alten Projektzustand erben.
- Vor Altpfad-Rückbau Abhängigkeiten einzeln verfolgen: `#context-series`, versteckte `#context-movie`-Brücke, `#preview-modal-overlay`, Serien-NFO-Agent, Duplikat-Upgrade-Modal und geteilte Profil-Dropdown-Aktualisierung (`ROADMAP #46`). Erst nach Parität und gezielten Regressionen entfernen; #46 kann auch andere Profilflüsse betreffen.
- Screenshot-Abweichung klären: [produktberater] beschreibt im 1440px-Bild kleine Duplikat-Chips, unterbrochene Dateinamen-Enden und eine möglicherweise abgeschnittene Episodenliste; zugleich wird berichtet, dass die 640px-Datei nur die Startseite zeigt und nicht den Serienkontext. Die Herkunft/Ansicht der 640px-Datei und die Layoutzustände am echten Serien-DOM vor einer Responsive-Festlegung verifizieren.
- Die zunächst erkannten Backend-Lücken gegen den Code bestätigen: `fsk`/`genres` in `generate_tvshow_nfo`, Serien-Multi-Provider-Vergleich, Serien-Artwork-Kandidaten und Transferstatus für übersprungene Dateien. Keine Dateiliste, Testdatei-Zuschnitte oder Modulgrenzen vor Codeprüfung raten.
- Prüfen, ob lokales Profil-Refresh aus `ROADMAP #46` betroffen ist, und wie Serienerkennung nach Kategorie getrennt wird (`/Serien` vs. `/Dokus/Doku-Serien`). Medientyp-Wechsel muss bei ungespeicherten Zuordnungen vor Zustandsverlust schützen.
- Bei der UI die fünf Themes auf Textkontrast (mindestens 4,5:1) und Fokus (mindestens 3:1) prüfen; sticky Tabellenkopf, Tastaturbedienung, schmale Viewports, lange Dateinamen, Duplikat-Chip und 20–30 Folgen handtesten. Status nie ausschließlich über Farbe kommunizieren.
- Umfang in überprüfbare Bauplan-Etappen schneiden. Die zuvor ausdrücklich ausgeklammerten manuellen Folgen-Thumbnail-Wähler bleiben ausgeschlossen; Alex hat stattdessen **automatische Worker-Thumbs** genehmigt. Multi-Backdrop/WebP und deren gezieltes Transfer-Cleanup sind ebenfalls ausdrücklich in den Scope aufgenommen und dürfen nicht als stillschweigende Umsetzung ohne Verifikation behandelt werden.
