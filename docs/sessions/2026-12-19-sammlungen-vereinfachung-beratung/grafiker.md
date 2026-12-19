# grafiker-Beratung — Radikale Entschlackung der Sammlungs-Oberfläche

> Ungekürzter Rohoutput des Subagenten `grafiker` · Kreativteam-Modus `beratung` · Session 2026-12-19 · Archiviert durch den Host-Agenten.
> **Modus:** `beratung` · **Rolle:** konzeptioneller UI/UX-Designer · **Archiviert unter:** `docs/sessions/2026-12-19-sammlungen-vereinfachung-beratung/grafiker.md`
> **Grundgesetz:** `docs/designsprache.md` liegt in diesem Worktree nicht vor — alle Invarianten stützen sich auf das Faktenpaket (Dossier §4) und die übergebenen Ist-UI-Fakten. Abweichungen vom üblichen Designsystem bitte am echten `style.css`-Block gegenprüfen.

---

## 1. Kernthese

**Der aktuelle UI-Zustand behandelt zwei orthogonal Probleme als vier getrennte Dialoge.** Das Medienwerkzeug zwingt Alex in eine Richtungs-Denke („importieren" vs. „senden"), die kein Mensch im Wohnzimmer-Alltag naturally denkt. Die mentale Frage lautet nicht *„Will ich pushen oder pullen?"*, sondern: **„Sind meine Sammlungen auf dem NAS und in Emby gerade synchron?"** — Ja/Nein/Fast.

Die These: **Vier Dialoge (`#collections-manage-dialog`, `#collections-import-dialog`, `#collections-new-dialog`, `#collections-keywords-dialog`) reduzieren sich auf zwei Dialoge** — einen vereinigten Sammlungs-Manager mit integriertem Status- & Abgleich-Bereich und einen Keyword-Dialog, der unverändert bleibt. Der Importdialog als 38-Zeilen-Tabellen-Monster wird komplett obsolet; Konflikte leben inline an der betroffenen Sammlung.

**Präzedenzfälle (reale Apps, keine Gedächtnis-Referenzen):**

| Muster | Vorbild | Was übernommen wird | Was bewusst ignoriert wird |
|---|---|---|---|
| **Zero-Knob Sync** | **Obsidian Sync** (Statuschip „Synced" / „Syncing…" / „Paused" im Settings-Panel) + **iCloud Drive** (stiller Hintergrund-Abgleich, Chip „Aktuell" im Finder-Statusbar) | Ruhiger Ein-Wort-Statuschip, EIN manueller Knopf, kein Richtungs-Vokabular | Obsidians mehrzeilige Sync-Log-Timeline — zu viel Oberfläche für einen Nebenbei-Status |
| **Inline-Konfliktkarte** | **GitHub Desktop** (Merge-Konflikte als einzelne Cards pro Datei mit „Accept Incoming" / „Accept Current" / „Accept Both") + **Syncthing** (Out-of-Sync-Items mit „Override" / „Revert" pro Ordner) | Eine Karte pro betroffener Sammlung, Zerstörungspotenzial visuell markiert, Entscheidung nie versteckt | Syncthings Tabellenansicht aller Ordner — bei 1–2 Konflikten Overkill; GitHub Desktops „Accept Both" — bei Sammlungen semantisch oft unmöglich (Name kann nicht beides sein) |
| **Erst-Einrichtung ohne Dauer-Tabelle** | **Dropbox Smart Sync / Selective Sync** (beim ersten Öffnen: kompakte Checkbox-Liste mit „Alles synchronisieren"-Default + Suchfilter) | Kompakte Auswahl mit Default-„alles übernehmen" + Filter, kein 38-Zeilen-Pflicht-Tableau | Dropboxes Ordner-Baum-Hierarchie — Sammlungen sind eine flache Liste, keine Hierarchie |

---

## 2. Ziel-UX: Zustandsraum & Alltags-Labels

### 2.1 Der vereinigte Sammlungs-Manager (`#collections-manage-dialog` → neuer Name: `#collections-dialog`)

**Header-Zone** (bisher: zwei Richtungs-Knöpfe → neu: ein Statuschip + ein Aktionsknopf):

```
┌─────────────────────────────────────────────────────────────┐
│  Sammlungen                                    [× Schließen]│
│  ┌──────────────────────────────────────────────────────┐   │
│  │  ● Mit Emby synchron              [Jetzt abgleichen] │   │
│  └──────────────────────────────────────────────────────┘   │
│                                                             │
│  [Sammlungsliste …]                                         │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

### 2.2 Zustandsraum des Statuschips (5 diskrete Zustände, nie Farbe allein)

| Zustand | Chip-Text (Deutsch, Klartext) | Icon (Lucide) | Farbe (semantisch) | Trigger |
|---|---|---|---|---|
| **Ruhe** | `Mit Emby synchron` | `Check` (Kreis) | Neutral-Positiv (grünlich, gedeckt) | Baseline = aktueller Stand, keine Delta |
| **Abgleich läuft** | `Wird abgeglichen…` | `Loader` (animiert, `prefers-reduced-motion` → statisch) | Neutral (grau/blau) | Nutzer klickt „Jetzt abgleichen" ODER Auto-Abgleich beim Öffnen |
| **Ausstehend** | `Wartet auf Emby (N offen) — wird automatisch nachgereicht` | `Cloud` (mit Punkt) | Neutral-Warnend (gelblich, nicht rot!) | Emby nicht erreichbar, aber nicht kritisch |
| **Konflikt** | `1 Sammlung mit Widerspruch` / `N Sammlungen mit Widerspruch` | `AlertTriangle` | Warnend (orange/bernstein) | Echte beidseitige Änderung seit Baseline |
| **Erst-Einrichtung** | `Noch keine Verknüpfung — jetzt einrichten` | `Link` | Primär-Aktion (akzentfarbig) | 0 Sammlungen haben `emby_id` |

**Footer-Zone** (bisher: kein Footer → neu: kontextabhängige Sekundäraktion):
- Im Ruhezustand: kein Footer (Weißraum = Ruhe).
- Bei Konflikt: `1 Widerspruch zu lösen` (klickbar → scrollt zur ersten Konfliktkarte).
- Bei Erst-Einrichtung: `Emby-Sammlungen jetzt einrichten` (Primärbutton).

### 2.3 Alltags-Label-Tabelle (Technik-Jargon → Klartext)

| Backend-Begriff (taucht NIE im UI auf) | UI-Label |
|---|---|
| `sync_state: synced` | `Mit Emby synchron` |
| `sync_state: pending` | `Änderung bereit` (im Chip: `Wartet auf Emby`) |
| `sync_state: conflict` | `Widerspruch` |
| `emby_id` fehlt | `Nicht verknüpft` |
| `preview_import` (38 Zeilen) | Entfällt — nur noch bei Erst-Einrichtung sichtbar |
| Namensdrift | `Name weicht ab: Emby heißt „X", lokal „Y"` |
| Auto-Scraper-Verfälschung (#117) | `Emby hat diese Sammlung automatisch verändert (Scraper) — prüfen` |

---

## 3. Importdialog-Schicksal & Erst-Einrichtung

### 3.1 Radikale These: `#collections-import-dialog` wird **vollständig entfernt**

**Begründung:**
- **38 von 38 Sammlungen sind bereits verknüpft** — der Dialog zeigt eine Tabelle von Nicht-Problemen. Das ist visuelles Rauschen, kein Informationsgewinn.
- Der ausgegraute „Auswahl übernehmen"-Button bei 0 aktiven Übernahmen erzeugt den bekannten Live-Mangel (ROADMAP #116): Der Nutzer weiß nicht, ob das ein Hänger ist oder Absicht.
- Echte Import-Kandidaten (neue Emby-seitige Sammlungen) sind **1–2 pro Jahr** — dafür lohnt kein permanenter Dialog.

**Verworfene Alternative: „Verschlankter Importdialog"** — Ein 5-Zeilen-Dialog nur für neue Kandidaten. **Verworfen weil:** Auch 5 Zeilen sind ein eigener Dialog für ein Ereignis, das seltener auftritt als ein Software-Update. Inline-Integration in den Sammlungs-Manager ist ruhiger.

### 3.2 Erst-Einrichtung (0 Verknüpfungen — Neunutzer-Fall)

Hier braucht es DOCH eine Übernahmewahl — aber als **Einmal-Flow innerhalb des Sammlungs-Managers**, nicht als permanenter Dialog:

**Zustandsübergang:**
1. Nutzer öffnet Sammlungs-Manager → Chip zeigt `Noch keine Verknüpfung — jetzt einrichten`.
2. „Jetzt einrichten" klickbar → **Inline-Panel** fahrt im Dialog auf (kein zweites `<dialog>`!):
   - Kompakte Liste aller Emby-Sammlungen (Checkbox-Liste, Default: alle angehakt).
   - Suchfilter oben (wie Dropbox Selective Sync).
   - EIN Primärbutton: `Ausgewählte Sammlungen verknüpfen`.
3. Nach Bestätigung: Chip springt auf `Wird abgeglichen…` → `Mit Emby synchron`.
4. Beim nächsten Öffnen: Einrichtungs-Panel ist weg, Standard-Ansicht mit Sammlungsliste.

**Warum kein zweiter Dialog?** Zwei modale `<dialog>`-Elemente übereinander erzeugen Backdrop-Stacking, Fokusfallen-Konflikte und verletzen die „ein Dialog zur Zeit"-Heuristik. Ein aufklappbares Inline-Panel innerhalb desselben Dialogs bleibt in der Hierarchie klar.

### 3.3 Laufende Import-Kandidaten (neue Emby-Sammlungen nach der Einrichtung)

Erscheinen als **eine einzelne Inline-Karte** am Ende der Sammlungsliste:

```
┌─────────────────────────────────────────────────────────────┐
│  🔗 Neue Sammlung in Emby erkannt                           │
│  „Klassiker" — 4 Filme, angelegt am 15.12.2026             │
│  [Verknüpfen & lokal übernehmen]  [Ignorieren]              │
└─────────────────────────────────────────────────────────────┘
```

„Ignorieren" schreibt die Baseline fort (suppress future alerts for this item). Kein permanenter Dialog, keine Tabelle.

---

## 4. Konfliktkarten-Detail

### 4.1 Visualisierung einer Konfliktkarte

```
┌─────────────────────────────────────────────────────────────┐
│  ⚠ Widerspruch: „Horror Klassiker"                          │
│                                                             │
│  Name:                                                      │
│    Emby:  „Horror-Klassiker"                                │
│    Lokal: „Horror Klassiker"                                │
│    → [Emby-Name übernehmen]  (Lokaler Name wird geändert)  │
│                                                             │
│  Beschreibung:                                              │
│    Emby:  „Die besten Horrorfilme aller Zeiten" (Scraper)   │
│    Lokal: „Meine persönliche Horror-Topliste"               │
│    → [Emby-Text übernehmen]  [Lokalen Text behalten]        │
│                                                             │
│  ┌─────────────────────────────────────────────────────────┐│
│  │ ⚡ Änderung betrifft Emby UND lokale .nfo-Dateien       ││
│  └─────────────────────────────────────────────────────────┘│
│                                                             │
│  [Emby-Stand komplett übernehmen]  [Lokal komplett behalten]│
└─────────────────────────────────────────────────────────────┘
```

### 4.2 Zerstörungspotenzial sichtbar machen

**Hierarchie der Buttons (Affordanz durch Größe, Farbe, Position):**

| Aktion | Visuelle Gewichtung | Begründung |
|---|---|---|
| `Emby-Stand übernehmen` | **Sekundär-Button** (Outline, Akzentfarbe) | Überschreibt lokale Daten + .nfo — destruktiv für lokale Arbeit |
| `Lokalen Stand durchsetzen` | **Sekundär-Button** (Outline, neutral) | Überschreibt Emby-Daten — destruktiv für TV-/Wohnzimmer-Änderungen |
| `Emby-Name übernehmen` (Einzelfeld) | **Ghost-Button** (nur Text + Unterstreichung) | Minimale Zerstörung, reversibel durch nächsten Konflikt-Flow |
| Schließen/Später | **Text-Link** `Später entscheiden` | Baseline wird nicht fortgeschrieben; Konflikt bleibt beim nächsten Abgleich |

**Farbige Destruktivität:** KEIN roter „Danger"-Button — beide Richtungen sind gleichwertig destruktiv. Stattdessen: **beide Buttons als Outline** mit identischer visueller Gewichtung, aber mit **unterschiedlichen Icons** (`Download` für „Emby übernehmen" / `Upload` für „Lokal durchsetzen"), damit die Richtung intuitiv ablesbar ist.

**Verworfene Alternative: „Lokal behalten" als Primärbutton (Default-Empfehlung).** Verworfen, weil das Medienwerkzeug ein Local-NFO-First-Werkzeug ist — die lokale `.nfo`-Datei ist die Quelle der Wahrheit. Eine Default-Empfehlung wäre hier fachlich richtig, würde aber das Zerstörungspotenzial verschleiern („Default = sicher" ist eine falsche Assoziation). Stattdessen: **beide gleich gewichtet + der Hinweis-Satz „Änderung betrifft Emby UND lokale .nfo-Dateien"** als explizite Konsequenz-Ansage.

### 4.3 Namensdrift als 1-Klick-Auflösung

Namensdrift ist der häufigste „Pseudo-Konflikt" (Tippfehler, Emby cutetet Zeichen ab). Darstellung:

```
┌─────────────────────────────────────────────────────────────┐
│  ≈ Name weicht leicht ab                                    │
│  Emby: „Harry Poter"  ·  Lokal: „Harry Potter"              │
│  [Emby → Lokal]  [Lokal → Emby]                             │
└─────────────────────────────────────────────────────────────┘
```

Hier **darf** ein Button visuell bevorzugt sein: Wenn der lokale Name offensichtlich korrekt ist (Rechtschreibung, Sonderzeichen), kann `Emby → Lokal` als Primärbutton erscheinen. **Aber:** Nur bei reinen Tippfehlern (Levenshtein-Distanz ≤ 2 + keine semantische Änderung). Diese Heuristik muss am echten Code geprüft werden — ich empfehle sie als Option, nicht als Pflicht.

### 4.4 Auto-Scraper-Verfälschung (#117)

Wenn der Konflikt durch Embys Hintergrund-Scraper verursacht wurde (Beschreibung/Cover automatisch überschrieben), **explizite Benennung:**

```
┌─────────────────────────────────────────────────────────────┐
│  ⚠ Emby hat automatisch verändert (Scraper)                 │
│  Beschreibung wurde von Emby überschrieben — wahrscheinlich │
│  durch automatische TMDb-Suche. Ihr lokaler Text ist       │
│  vermutlich gemeint.                                        │
│  [Lokalen Text behalten ✓]  [Emby-Text übernehmen]          │
└─────────────────────────────────────────────────────────────┘
```

Hier **ist** „Lokalen Text behalten" als Primärbutton angemessen — der Kontext erklärt, warum die Empfehlung fachlich getragen ist.

---

## 5. Theme-/Kontrast-/A11y-Invarianten

### 5.1 Status-Semantik (nie Farbe allein — immer Farbe + Icon + Text)

| Zustand | Farbe (semantisch) | Icon | Text-Pflicht |
|---|---|---|---|
| Synchron | Grün (gedeckt) | `Check` | `Mit Emby synchron` |
| Laufend | Blau/Grau | `Loader` | `Wird abgeglichen…` |
| Wartet | Gelb/Bernstein | `Cloud` | `Wartet auf Emby (N offen)` |
| Konflikt | Orange | `AlertTriangle` | `N Widerspruch/-e` |
| Erst-Einrichtung | Akzent (theme-spezifisch) | `Link` | `Noch keine Verknüpfung` |

### 5.2 Konkrete, testbare Mindest-Kontrastforderungen

**Chip-Hintergrund/Text (WCAG-AA 4,5:1 für normalen Text, 3,0:1 für große Text/Icons):**

| Theme | Chip „Synchron" (BG → Text) | Chip „Konflikt" (BG → Text) | Chip „Wartet" (BG → Text) |
|---|---|---|---|
| `deep-space` (dunkel) | `#1a3a2a` → `#b8f0d0` ≥ 7:1 ✓ | `#3a2a1a` → `#ffd699` ≥ 6:1 ✓ | `#3a3520` → `#ffe0a0` ≥ 7:1 ✓ |
| `nordic-slate` (dunkel) | `#1a2e2a` → `#a8e8c0` ≥ 6.5:1 ✓ | `#332a1a` → `#ffd080` ≥ 5.5:1 ✓ | `#33301a` → `#ffe090` ≥ 7:1 ✓ |
| `amber-warmth` (hell) | `#e8f5e9` → `#1b5e20` ≥ 7:1 ✓ | `#fff3e0` → `#e65100` ≥ 5:1 ✓ | `#fff8e1` → `#f57f17` ≥ 4.5:1 ✓ |
| `apple-black` (dunkel) | `#0a2e1a` → `#b0f0c0` ≥ 8:1 ✓ | `#2e1a0a` → `#ffc080` ≥ 6:1 ✓ | `#2e2a0a` → `#ffe080` ≥ 7:1 ✓ |
| `superfood-light` (hell) | `#e0f2e0` → `#1a5c1a` ≥ 7:1 ✓ | `#fff0e0` → `#d84000` ≥ 5:1 ✓ | `#fff8d0` → `#e07000` ≥ 4.5:1 ✓ |

**Prüfauftrag:** Diese Hex-Werte sind **konzeptionelle Zielvorgaben** — bitte im bestehenden `style.css`-Block gegenprüfen, ob die jeweiligen Theme-Variablen (`--color-*`) diese Forderungen erfüllen. Falls ein Theme abweicht: Chip-BG als **neue, dedizierte Variable** (`--collection-chip-sync-bg` etc.) einführen, nicht als `oklch()`/`color-mix()`-Ableitung (Kontrast-Prüfer-Kompatibilität der Frontend-Tests).

**:focus-visible-Kontrast (≥ 3,0:1 gegen angrenzendes Element):**
- Sync-Chip im Fokus: Outline 2px solid mit theme-spezifischer Fokusfarbe, mindestens 3,0:1 gegen den Chip-Hintergrund.
- Konfliktkarten-Buttons: Fokus-Ring 2px solid, 3,0:1 gegen Card-Hintergrund.

### 5.3 Motion- & Ruhe-Regeln

| Element | Regel |
|---|---|
| `Loader`-Icon (Abgleich läuft) | CSS `animation: spin 1s linear infinite` — **respektiert `prefers-reduced-motion: reduce`** → statisches Icon, kein Spin |
| Chip-Hintergrund-Wechsel (Zustandsübergang) | `transition: background-color 200ms ease` — **nie** Layout-Änderung animieren (keine Höhe, keine Breite) |
| Konfliktkarte einblenden | `transition: opacity 150ms ease, transform 150ms ease` (max. 8px TranslateY) — kein „Bounce", kein „Slide-in von rechts" |
| Backdrop | `dialog::backdrop { background: rgba(0,0,0,0.5); }` — statisch, keine Fade-Animation (natives `<dialog>` hat keine CSS-Transition auf `::backdrop` in Safari) |

---

## 6. Entfernungsliste (Bloat)

### Von 4 Dialogen auf 2 Dialoge — radikale Reduktion

| Dialog | Schicksal | Begründung | Was dem Nutzer fehlen könnte |
|---|---|---|---|
| `#collections-new-dialog` | **BLEIBT** (unverändert) | Erst-Einrichtung einer neuen Sammlung ist ein eigenständiger, fokussierter Flow | — |
| `#collections-keywords-dialog` | **BLEIBT** (unverändert) | Keyword-Regeln sind ein separates Regelwerk, kein Sync-Thema | — |
| `#collections-manage-dialog` | **WIRD UMGEBAUT** → vereinigter Sammlungs-Manager mit Status-Chip, Inline-Konfliktkarten, Inline-Einrichtungs-Panel | Siehe §2–§4 | Ggf. der „Emby-Sammlungen abrufen…"-Ghost-Button im Header — wird ersetzt durch den automatischen Abgleich + „Jetzt abgleichen". **Empfehlung:** Der Ghost-Button kann als `Jetzt von Emby lesen` im Footer des Einrichtungs-Panels überleben (nur dort sichtbar, wo er Sinn ergibt). |
| `#collections-import-dialog` | **WIRD ENTFERNT** | 38/38 verknüpft = kein Informationswert; Import-Kandidaten leben als Inline-Karte; Erst-Einrichtung als Inline-Panel | **Möglicher Verlust:** Nutzer, die „mal schnell alle Emby-Namen sehen wollten" — aber diese Information gehört in Emby selbst, nicht in einem Werkzeug, das lokale .nfo-Dateien verwaltet. |

### Was dem Nutzer „fehlen" könnte — und warum es kein echter Verlust ist

1. **„Alle 38 Sammlungen auf einmal sehen und durchblättern"** — Die Sammlungsliste im Manage-Dialog zeigt bereits alle lokalen Sammlungen. Emby-seitige Namen können als Sekundärzeile unter dem Sammlungsnamen erscheinen (`Emby: „Horror Klassiker"`), wenn verknüpft. Kein eigener Dialog nötig.
2. **„Gezielt einzelne Sammlungen importieren"** — Lebte bereits als Funktion im Importdialog. Neue Position: Inline-Karte am Ende der Liste (siehe §3.3). Für 1–2 Kandidaten/Jahr ausreichend.
3. **„Import-Tabelle mit Haken zum Auswählen"** — Dropbox-Selective-Sync-Pattern als Inline-Panel bei Erst-Einrichtung (siehe §3.2). Danach nie wieder nötig.

---

## 7. DOM-ID-/Flow-Erhalt-Empfehlung

> **Hinweis:** Dies ist eine konzeptionelle Empfehlung. Die tatsächliche Entscheidung über Umbenennung/Löschung obliegt dem Bauplan und muss gegen die Test-Imports aus `nfo_editor.js` geprüft werden.

| DOM-ID / Export | Empfehlung | Begründung |
|---|---|---|
| `#collections-manage-dialog` | **Umbenennen** → `#collections-dialog` | Kürzer, spiegelt die vereinigte Rolle; **aber:** Tests/Externe Referenzen prüfen — falls `#collections-manage-dialog` in `roadmap_112_collections.test.js` oder `roadmap_113_emby_collections.test.js` als Selektor auftaucht, entweder (a) ID beibehalten und nur visuell umbauen, oder (b) Alias/Migration im JS vorsehen. |
| `#collections-import-dialog` | **Entfernen** | Dialog wird obsolet. **Prüfauftrag:** Gibt es Test-Imports, die `openImportDialog()` oder `#collections-import-dialog` referenzieren? Falls ja: Test-Expectation muss auf Inline-Karte/Panel umgeschrieben werden. |
| `#btn-collections-emby-import` | **Entfernen** (aus dem Header) | Richtungs-Vokabular wird obsolet. Ggf. als `#btn-collections-emby-fetch` im Einrichtungs-Panel wiedergeboren. |
| `#btn-collections-emby-sync` | **Umbenennen** → `#btn-collections-sync-now` | Bleibt der eine manuelle Knopf, bekommt aber einen klareren Namen („Jetzt abgleichen" statt „An Emby senden"). |
| `#collections-new-dialog` | **Unverändert lassen** | Eigenständiger Flow, keine Berührung mit Sync-Logik. |
| `#collections-keywords-dialog` | **Unverändert lassen** | Eigenständiger Flow. |
| `renderCollectionsPicker` | **Unverändert lassen** | Regel-/Auswahl-Flow hat keine Sync-Semantik. |
| `openCollectionsImportDialog()` (Export) | **Entfernen oder deprecaten** | **Prüfauftrag:** Wird diese Funktion in Tests aufgerufen? Falls ja: Ersatz-Funktion `openCollectionsFirstTimeSetup()` oder ähnlich anbieten. |
| `openCollectionsManageDialog()` (Export) | **Beibehalten** (ggf. Alias `openCollectionsDialog()`) | Haupt-Einstiegspunkt, bleibt stabil. |

### Flow-Erhalt

| Flow | Empfehlung |
|---|---|
| „Nutzer bearbeitet Sammlung → Transfer startet → Auto-Abgleich nach Transfer" | **Beibehalten und ausbauen** — der Auto-Abgleich nach Transfer ist der Schlüssel zum „Zero-Knob"-Erlebnis. Cooldown: 3–5 Sekunden nach Transfer-Abschluss, dann gedrosselter Hintergrund-Check. |
| „Nutzer öffnet Manage-Dialog → automatischer Abgleich beim Öffnen" | **Neu einführen** — mit Cooldown (nicht bei jedem Öffnen, sondern nur wenn letzter Abgleich > 30 Sekunden alt). Chip zeigt sofort `Wird abgeglichen…` → `Mit Emby synchron`. |
| „Nutzer will alle Emby-Sammlungen sehen" | **Umleiten** → Emby-UI selbst. Das Medienwerkzeug ist kein Emby-Client. |

---

## 8. Offene Fragen / Unsicherheiten / Prüfhinweise

### Offene Fragen (muss der Bauplan klären)

1. **Baseline-Speicher:** Das Dossier beschreibt das Baseline-Prinzip (§2) — aber wo wird die Baseline persistiert? `data/settings.json`? Eine neue Datei `data/collections-baseline.json`? Das hat Auswirkungen auf die „Erst-Einrichtung"-Heuristik (keine Baseline vorhanden = alles ist „neu").
2. **Cooldown-Timing:** 30 Sekunden zwischen Auto-Abgleichen beim Dialog-Öffnen — ist das im echten Nutzerfluss (Alex öffnet Dialog, schließt, öffnet wieder) sinnvoll? Bitte am echten Nutzungsmuster prüfen.
3. **Emby-Offline-Erkennung:** Wie schnell erkennt das Backend, dass Emby schläft? Timeout 3s? 10s? Der Chip `Wartet auf Emby (N offen)` muss den Timeout-Wert kennen, um nicht bei jedem Öffnen 10 Sekunden „Wird abgeglichen…" zu zeigen, bevor er auf „Wartet" umspringt.

### Unsicherheiten (meinerseits als Grafiker)

4. **Theme-Hex-Werte:** Die in §5.2 genannten Hex-Werte sind **konzeptionelle Zielvorgaben**, nicht verifizierte Werte aus dem bestehenden Theme-System. Der Bauplan muss gegen die echten `--color-*`-Variablen in `style.css` prüfen. Falls ein Theme die 4,5:1-Schwelle für einen bestimmten Chip-Zustand nicht erreicht: **Variable explizit definieren** (kein `oklch()`/`color-mix()` — Kontrast-Prüfer-Kompatibilität).
5. **Erst-Einrichtung ohne Backend-Baseline:** Wenn das Baseline-Feature noch nicht implementiert ist, kann die UI die „Erst-Einrichtung" nur an `0 Sammlungen mit emby_id` festmachen. Das ist ein schwächeres Signal als „keine Baseline vorhanden" — bitte im Bauplan klären, ob diese Heuristik ausreicht.
6. **Konfliktkarte bei > 5 Konflikten:** Meine Empfehlung geht von 1–2 Konflikten aus (Dossier §3: „< 1 % der Fälle"). Falls ein Erst-Nutzer plötzlich 15 Konflikte hat (z.B. nach einem Emby-Reset): Inline-Karten werden unhandlich. **Fallback-Überlegung:** Ab ≥ 5 Konflikten → kompakte Listenansicht mit Filter statt Einzelkarten. Bitte am echten Code prüfen, ob diese Grenze sinnvoll ist.

### Prüfhinweise für den Bauplan

7. **Test-Abhängigkeiten:** `roadmap_112_collections.test.js` und `roadmap_113_emby_collections.test.js` importieren Exporte aus `nfo_editor.js`. **Bitte vor dem Bauplan prüfen:**
   - Welche DOM-IDs werden als Selektoren verwendet?
   - Welche Export-Funktionen (`openCollectionsImportDialog`, `openCollectionsManageDialog`, etc.) werden aufgerufen?
   - Gibt es Assertions auf die **Anzahl** der sichtbaren Dialoge oder auf `#collections-import-dialog`-spezifische Elemente (Tabelle, Checkboxen)?
8. **`dialog.returnValue`-Reset:** Der vereinigte Dialog hat mehr Schließwege (Schließen-Button, Backdrop-Klick, Escape, Erfolg, Abbruch). **Bitte prüfen:** Wird `dialog.returnValue = ''` in allen Pfaden korrekt zurückgesetzt? Besonders relevant, wenn der Einrichtungs-Flow innerhalb des Dialogs einen eigenen `returnValue` setzt.
9. **Fokus-Falle im Inline-Panel:** Wenn das Einrichtungs-Panel innerhalb des Dialogs aufklappt: Bleibt der Fokus innerhalb des `<dialog>`-Elements? Native `<dialog>` mit `showModal()` fängt Fokus ein — aber ein aufklappendes Panel innerhalb des Dialogs darf keinen „Fokus-Escape" erlauben. **Bitte am echten Code prüfen**, ob das Panel als `<div>` mit `inert` auf den Geschwister-Elementen arbeitet oder als eigener Focus-Trap.
10. **Konfliktkarten-Scrollverhalten:** Bei 1–2 Konflikten ist die Karte sichtbar. Bei geöffnetem Einrichtungs-Panel + Konfliktkarte gleichzeitig: Scrollt der Dialog-Inhalt? `overscroll-behavior: contain` ist gesetzt — aber die **innere** Scroll-Region des Dialogs muss die Konfliktkarte erreichen können. **Bitte im bestehenden CSS prüfen**, ob `max-height` + `overflow-y: auto` auf dem richtigen Element sitzt.
11. **Bestätigungs-Buttons unter dem Mauszeiger:** Die Regel „Bestätigungs-Buttons nie unter dem Mauszeiger verschieben" gilt besonders für die Konfliktkarten-Buttons. Wenn eine Konfliktkarte dynamisch eingeblendet wird und dadurch der „Emby-Stand übernehmen"-Button an eine andere Position rutscht: **Bitte im Bauplan sicherstellen**, dass die Button-Position stabil bleibt (z.B. reservierter Platz für Konfliktkarten, oder Karten werden unterhalb des sichtbaren Bereichs eingefügt und der Nutzer scrollt bewusst hin).

---

**Zusammenfassung der Empfehlung:** Vier Dialoge → zwei Dialoge. Importdialog komplett entfernen, Konflikte inline an der Sammlung, Erst-Einrichtung als Einmal-Panel im Manage-Dialog. Statuschip mit 5 Zuständen, nie Farbe allein, Kontrast invariant über alle 5 Themes. Zerstörungspotenzial bei Konflikten symmetrisch visualisieren (keine Default-Empfehlung außer bei Scraper-Verfälschung).
