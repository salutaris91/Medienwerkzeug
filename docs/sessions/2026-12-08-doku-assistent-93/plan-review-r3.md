# Interner Plan-Review — Runde 3 (`2026-12-08-doku-assistent-93`)

> Finale Gegenprüfung durch denselben unabhängigen Read-Only-Plan-Reviewer (`80e5869c-3f90-46f9-a644-1f41fedd69a1`).

---

### Ergebnis Runde 3 (Finaler Plan-Review)

Alle 9 Einwände aus Runde 1 sowie alle 3 Test-Vertrags-Präzisierungen aus Runde 2 sind in `docs/sessions/2026-12-08-doku-assistent-93/briefing.md` und `docs/sessions/2026-12-08-doku-assistent-93/ALEX_ZUSAMMENFASSUNG.md` vollständig, widerspruchsfrei und ohne neue Folgefehler aufgelöst:

- **E1 Test- & Offline-Container-Sicherheit:** `_fetch_mediathek_html_safe` schützt sowohl `resolve_mediathek_url_metadata` als auch `resolve_mediathek_url_topic` inkl. Tailscale/CGNAT (`100.64.0.0/10`), NAT64 (`64:ff9b::/96`), IPv4-mapped/6to4/Teredo und Redirect-Re-Validierung (`max 3` Hops); `response.read(max_bytes + 1)` + cursorbasiertes `_FakeResponse.read(self, amt=None)` sowie `socket.getaddrinfo`-Mocks in allen drei bestehenden Scraping-Mock-Tests sichern den Offline-Gate-A2-Lauf (`--network none`) ohne Mock-Backdoor im Produktivcode ab. `gui/api/queue_api.py` ist im Dateiscope enthalten, `processor.py` übergibt `provider=provider` signaturkompatibel für Nicht-TMDb-Provider, und `generate_movie_nfo` fängt alle Mediathek- sowie `manual`/`local_info`-Aufrufe vor TMDb ab.
- **E2 Frontend-, Kontrast- & Bestands-Testverträge:** Lazy `/api/scan-project`-Nachladen erst in `goToStep(2)` innerhalb eines stillen `try/catch` mit Stale-Guard hält `av1_smart_conversion.test.js:655` und synchrone Mock-Throws in `film_wizard.test.js:727` grün; Primär-Vorrang in `buildMovieBasePayload()` gilt gezielt für `selectedMovie.provider === "mediathek"`; neue CSS-Regeln liegen außerhalb des E4-Hex-Verbotsblocks (`provider_badges.test.js:511–528`) mit verifiziertem Kontrast `>= 4,5:1` / `>= 3:1` in allen 5 Themes inkl. `superfood-light`; alle 6 `unlockedMovieProjects`-Harnesses sowie `film_wizard.test.js:1883–1904` sind erfasst; `ROADMAP.md` bleibt strikt auf `#93`, `#47`, `#108` und `#109` beschränkt.
- **Freigabe- & Git-Invariante:** `status: draft` ist gewahrt, Produktiv- und Testcode im Worktree sind unberührt, und `F1`–`F3` (inkl. `design-frage` und `sicherheits-frage`) liegen mit vollständigen Executive Recommendations sauber bei Alex.

### Restrisiken & ungeprüfte Punkte
1. **Live-Markup externer Senderseiten (ungeprüft im Read-Only-Review):** Künftige Sender-Umbauten oder Depublikationen bleiben ein transparent benanntes Betriebsrisiko (abgefedert durch `ffprobe`-Tags, `.txt`-Sidecar und Dateinamen-Fallback).
2. **FP2-Nachzug bei abweichender Alex-Wahl:** Falls Alex an Freigabepunkt 2 bei `F1`, `F2` oder `F3` von der Empfehlung abweicht, werden die mit *„vorbehaltlich FP2 `F1`/`F2`/`F3`“* markierten Stellen vor dem Setzen von `status: approved` nachgezogen.

```text
VERDICT: APPROVE
Keine offenen Einwände.
```
