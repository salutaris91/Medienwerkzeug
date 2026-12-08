# Interner Plan-Review — Runde 1 (`2026-12-08-doku-assistent-93`)

> Unabhängiger Read-Only-Prüflauf (`80e5869c-3f90-46f9-a644-1f41fedd69a1`) gegen `briefing.md`, `ALEX_ZUSAMMENFASSUNG.md`, alle 4 Kreativteam-Rohoutputs (`produktberater.md`, `grafiker.md`, `advocatus.md`, `scout.md`), `marktrecherche.md`, den echten Codebestand im Worktree und die Hausregeln.

---

### Findings (sortiert nach Schwere)

1. **[kritisch] Unauflösbarer Spezifikations- und Test-Widerspruch in E1 bei Mediathek-URLs (`briefing.md:68, 69, 100` vs. `tests/test_remove_youtube_e1.py:219–232` und `tests/test_utils.py:2504–2546`):**
   `tests/test_remove_youtube_e1.py:220–231` und `tests/test_utils.py:2504–2546` mocken `resolve_mediathek_url_topic` auch für `type="movie"` / `type="doku"` und assertieren `url_mediathek:...`. `E1-AK1(d)`, `E1-AK2(c)/(d)` und das E1-Abbruchkriterium müssen zwischen unantastbarer Whitelist-/YouTube-Abwehr + `type=tv`-Pfad einerseits und gezielter Vertrags-Anpassung der `type=movie`/`type=doku`-Assertions in diesen beiden Tests andererseits trennen.
2. **[kritisch] Streaming-`max_bytes` in `_open_with_retry` bricht bestehende Test-Doubles (`tests/test_metadata_retry.py:28` & `tests/test_mediathek_url_resolution.py:31, 54, 115`) + offene SSRF-Lücke auf dem TV-Mediathek-URL-Pfad:**
   `_FakeResponse.read(self)` hat keinen `amt`-Parameter; `MagicMock.read` liefe in einer `while True: read(chunk)`-Schleife endlos; `resolve_mediathek_url_topic` muss auf dem Netzwerkpfad ebenfalls `_fetch_mediathek_html_safe` nutzen, und die IP-Prüfung muss explizit `ip.is_global == True` inkl. Sperre von Tailscale/CGNAT (`100.64.0.0/10`), IPv4-mapped/6to4/Teredo und NAT64 (`64:ff9b::/96`) erzwingen.
3. **[kritisch] Ungeklärte Backend-/Payload-Verträge für `media_type == "doku"` und `provider == "mediathek" | "local_info"`:**
   `/api/metadata/fetch` (`search_api.py:919, 924`) liefert für `media_type="doku"` `{}`; `/api/preview_process` & `/api/process` (`queue_api.py:125`) erwarten weiterhin `media_type: "movie"` mit Doku-Kategorie-IDs; `processor.py:2953, 3044` übergibt `provider` bisher nicht an `generate_movie_nfo`; `film_wizard.js:1314` überschreibt primäres `"mediathek"` mit ko-geladenem `"tmdb"` bzw. dürfte `"local_info"` nie als Backend-Provider senden; Sender-Suffix `" [<Sender>]"` muss bei Fallback-Titeln bereinigt werden.
4. **[kritisch] Theme-Kontrastfalle in `superfood-light` (`grafiker.md:707–708` vs. `style.css:159–188`):**
   `--accent` (`#f08aa0`) auf `#ffffff` hat nur `2,37:1` (`< 3:1` / `< 4,5:1`), `color-mix(in srgb, var(--text-main) 55%, transparent)` nur `3,27:1` (`1,60:1` gedimmt). Pflicht-Vorgabe: `var(--text-muted)` ohne Opacity-Dimmung für Hilfs-/Metatexte und explizite `body.theme-superfood-light`-Overrides (`var(--primary)` `#1b3456` / dunkle Statusfarben).
5. **[wichtig] `ReferenceError` in 6 bestehenden Frontend-Test-Harnesses + `scanProject`-Race-Condition (`app.js:3154–3192`), `detectInboxGroups` (`app.js:11561–11562`) & Pro-Item-Zielkategorie in `loadQueueItemAt` (`film_wizard.js:3018–3091`).**
6. **[wichtig] Datenfluss-Lücke für `local_metadata` / `file_duration_seconds` in der Vorab-Queue (`film_wizard.js:3036`) & Dual-DOM-Parität `index.html` ↔ `buildWizardDom()` (`film_wizard.js:189–380`).**
7. **[wichtig] Ungebetene und für `#35` sachlich falsche `ROADMAP.md`-Bereinigung fremder Alt-Items (`#35`/`#46`/`#53`/`#67`) in `E2-AK6(d)` — streichen.**
8. **[wichtig] `mediathek_item:`-Re-Lookup für URL-Treffer nach Cache-Ablauf (URL-Re-Resolve statt nur `MediathekViewWeb`) & Respektierung explizit geleerter `nfo_overrides` (`genres: []`) in `generate_movie_nfo`.**
9. **[kosmetisch] Modusabhängige UI-Texte im Doku-Modus (`Doku suchen`, Queue-Skip/Close-Text, Smart-Inbox-Sammelbutton), `Number(v) >= 142`-Versionscheck in `E2-AK6(b)` und Gate-A2-Profil-Hinweis in `ALEX_ZUSAMMENFASSUNG.md`.**

---

```text
VERDICT: REVISE
```
