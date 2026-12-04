# Zusammenfassung für Alex: Automatischer Aufräum-Vorschlag & Projekt-Darstellung (`ROADMAP #107`)

## Was wird gemacht?
Wir bauen das Aufräumen von Inbox und Outbox in **zwei aufeinanderfolgenden Etappen** neu: In **Etappe 1** bekommt der Aufräum-Dialog eine saubere Gruppierung nach echten Filmen und Serien/Staffeln, hakt automatisch nur noch das an, was nachweislich schon auf dem NAS liegt (bzw. reinen Begleit-Müll in der Inbox), und sperrt laufende Aufträge sowie Dateiverknüpfungen zuverlässig ab. In **Etappe 2** folgt ein kleines lokales Übertragungs-Gedächtnis für `pCloud` und aufbewahrte Inbox-Originalvideos sowie ein ruhiges, für 24 Stunden ausblendbares Vorschlags-Banner direkt auf der Startseite unter `Deine Projekte`.

## Warum?
Heute bleibt nach jeder Verarbeitung eine volle Arbeitskopie in der Outbox liegen, während der alte Aufräum-Dialog pauschal jede Datei anhakt, Filme und Serien unübersichtlich zusammenwirft und laufende Übertragungen nicht schützt. Mit dem Umbau gibst du belegten Speicherplatz mit wenigen Klicks sicher über die Quarantäne frei, ohne NAS- oder Cloud-Bestände zu gefährden.

## Risiken in Klartext
- **Manuelles Löschen auf `pCloud` außerhalb der App:** Weil ein Live-Abruf bei `pCloud` beim Starten der App zu langsam wäre, merkt sich Etappe 2 erfolgreiche `pCloud`-Uploads lokal; löschst du später manuell eine Datei direkt in `pCloud`, weiß das lokale Gedächtnis davon nichts (die Live-Prüfung gegen dein NAS läuft aber immer zusätzlich mit).
- **Extremfall zweier gleich großer Fassungen:** Der schnelle Abgleich prüft Dateigröße und Zeitstempel (statt minutenlang Prüfsummen über das Netzwerk zu berechnen); hätten zwei unterschiedliche Schnittfassungen desselben Titels aufs Byte dieselbe Größe und Zeit, gälte die Datei als vorhanden — als Sicherheitsnetz verschiebt das Aufräumen aber immer nur in die Quarantäne statt endgültig zu löschen.
- **Etappe 1 bei aktivem `pCloud`-Ziel:** Solange Etappe 2 noch nicht ausgerollt ist, zeigt Etappe 1 bei aktivem `pCloud`-Ziel ehrlich *„Auf NAS · Cloud ungeprüft“* an und hakt diese Projekte noch nicht von selbst an.

## Offene Fragen an dich
Keine offenen Fragen — alle 13 Detailbefunde des internen Plan-Reviewers (u. a. zu macOS-Systemdateien wie `.DS_Store`/`._*`, mehrteiligen Zielpfaden und bestehenden Tests) sind bereits im Bauplan aufgelöst (`VERDICT: APPROVE` in Runde 3).

## Deine Entscheidung
- [ ] Freigabe — weiter zur Ausführung (Etappe 1 und danach Etappe 2 jeweils über Gate A2 mit Worker-Profil `standard`)
- [ ] Rückfragen / Anpassungswünsche
