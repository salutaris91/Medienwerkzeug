"""Tests für Strukturindex, Lazy-NFO-Cache, Invalidierung und Single-Flight (ROADMAP #106)."""

import os
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import patch

import gui.core.similar_titles as st_mod
from gui.core.similar_titles import (
    clear_similar_titles_cache,
    find_movie_folders_by_id,
    find_similar_movie_folders_by_name,
    invalidate_similar_titles_cache,
)


def _write_nfo(folder: Path, content: str, filename: str = "movie.nfo") -> Path:
    folder.mkdir(parents=True, exist_ok=True)
    nfo_path = folder / filename
    nfo_path.write_text(content, encoding="utf-8")
    return nfo_path


class TestSimilarTitlesCache(unittest.TestCase):
    def setUp(self):
        clear_similar_titles_cache()
        self.addCleanup(clear_similar_titles_cache)
        self.temp_dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp_dir.cleanup)
        self.movies_dir = Path(self.temp_dir.name) / "Filme"
        self.movies_dir.mkdir(parents=True, exist_ok=True)

    def test_ak1_lazy_nfo_reads_warm_hits_and_primary_nfo_extensions(self):
        """AK1: 0 NFO-Reads bei manual/ofdb/Stufe 2, <=1 beim Kaltstart, 0 bei Warm-Hit, .webm/.m2ts-Parität."""
        _write_nfo(self.movies_dir / "Matrix (1999)", "<movie><tmdbid>603</tmdbid></movie>")
        _write_nfo(self.movies_dir / "Excluded Film", "<movie><tmdbid>999</tmdbid></movie>")

        # .webm und .m2ts lösen <videostem>.nfo auf (9er-Set wie find_primary_nfo)
        webm_dir = self.movies_dir / "Webm Film"
        webm_dir.mkdir(parents=True, exist_ok=True)
        (webm_dir / "clip_cut.webm").write_bytes(b"vid")
        _write_nfo(webm_dir, "<movie><tmdbid>1111</tmdbid></movie>", filename="clip_cut.nfo")

        m2ts_dir = self.movies_dir / "Bluray Film"
        m2ts_dir.mkdir(parents=True, exist_ok=True)
        (m2ts_dir / "disc_main.m2ts").write_bytes(b"vid")
        _write_nfo(m2ts_dir, "<movie><tmdbid>2222</tmdbid></movie>", filename="disc_main.nfo")

        # Ebene-1-Ordner mit nur .webm (ohne .nfo und ohne VIDEO_EXTENSIONS) bleibt Genre-Ordner
        genre_with_webm = self.movies_dir / "GenreWebm"
        genre_with_webm.mkdir(parents=True, exist_ok=True)
        (genre_with_webm / "trailer.webm").write_bytes(b"trailer")
        (genre_with_webm / "Matrix Reloaded (2003)").mkdir(parents=True, exist_ok=True)

        read_calls = []
        orig_read = st_mod.read_nfo_metadata

        def _counting_read(path):
            read_calls.append(path)
            return orig_read(path)

        with patch("gui.core.similar_titles.read_nfo_metadata", side_effect=_counting_read):
            # (a) manual, ofdb, leere movie_id und Stufe 2 öffnen 0 NFOs
            for provider, movie_id in (("manual", "603"), ("ofdb", "603"), ("tmdb", "")):
                self.assertEqual(find_movie_folders_by_id(str(self.movies_dir), provider, movie_id), [])
            similar = find_similar_movie_folders_by_name(str(self.movies_dir), "Matrix (1999)")
            self.assertEqual(
                [item["relative_path"] for item in similar],
                ["Matrix (1999)", "GenreWebm/Matrix Reloaded (2003)"],
            )
            self.assertEqual(read_calls, [])

            # (b) Kaltstart liest jede nicht ausgeschlossene NFO höchstens 1x
            exact = find_movie_folders_by_id(
                str(self.movies_dir), "tmdb", "603", exclude_folder="Excluded Film"
            )
            self.assertEqual(exact, [{"folder": "Matrix (1999)", "relative_path": "Matrix (1999)"}])
            self.assertEqual(len(read_calls), 3)
            self.assertTrue(all("Excluded Film" not in p for p in read_calls))

            # (c) Folgeaufrufe (Warm-Hit) inkl. .webm/.m2ts öffnen 0 weitere NFOs
            read_calls.clear()
            self.assertEqual(
                find_movie_folders_by_id(str(self.movies_dir), "tmdb", "1111", exclude_folder="Excluded Film"),
                [{"folder": "Webm Film", "relative_path": "Webm Film"}],
            )
            self.assertEqual(
                find_movie_folders_by_id(str(self.movies_dir), "tmdb", "2222", exclude_folder="Excluded Film"),
                [{"folder": "Bluray Film", "relative_path": "Bluray Film"}],
            )
            self.assertEqual(read_calls, [])

    def test_ak2_folder_mutations_inode_replace_and_selective_invalidation(self):
        """AK2: Ebene-1- & Ebene-2-Mutationen getrennt, In-place-NFO-Update & os.replace, Nachbar-NFOs bleiben warm."""
        nfo_a = _write_nfo(self.movies_dir / "Film A", "<movie><tmdbid>1001</tmdbid></movie>")
        nfo_b = _write_nfo(self.movies_dir / "Film B", "<movie><tmdbid>2002</tmdbid></movie>")
        genre_dir = self.movies_dir / "Action"
        _write_nfo(genre_dir / "Genre Film 1", "<movie><tmdbid>3003</tmdbid></movie>")

        # Warm-Up
        self.assertEqual(
            find_movie_folders_by_id(str(self.movies_dir), "tmdb", "1001"),
            [{"folder": "Film A", "relative_path": "Film A"}],
        )

        # (1) Ebene 1 allein: neuer & gelöschter Ordner auf Root-Ebene (Genre-Ordner bleibt unverändert)
        new_l1 = self.movies_dir / "Inception (2010)"
        new_l1.mkdir()
        st_root = os.stat(self.movies_dir)
        os.utime(self.movies_dir, ns=(st_root.st_atime_ns, st_root.st_mtime_ns + 1_000_000_000))
        sim_l1 = find_similar_movie_folders_by_name(str(self.movies_dir), "Inception")
        self.assertEqual([item["relative_path"] for item in sim_l1], ["Inception (2010)"])

        new_l1.rmdir()
        st_root = os.stat(self.movies_dir)
        os.utime(self.movies_dir, ns=(st_root.st_atime_ns, st_root.st_mtime_ns + 2_000_000_000))
        self.assertEqual(find_similar_movie_folders_by_name(str(self.movies_dir), "Inception"), [])

        # (2) Ebene 2 allein: neuer & gelöschter Ordner im Genre-Ordner bei unveränderter Root-Signatur
        root_sig_before = (os.stat(self.movies_dir).st_mtime_ns, os.stat(self.movies_dir).st_ino)
        new_l2 = genre_dir / "Inception Bonus (2010)"
        new_l2.mkdir()
        st_genre = os.stat(genre_dir)
        os.utime(genre_dir, ns=(st_genre.st_atime_ns, st_genre.st_mtime_ns + 1_000_000_000))
        self.assertEqual(
            (os.stat(self.movies_dir).st_mtime_ns, os.stat(self.movies_dir).st_ino),
            root_sig_before,
        )
        sim_l2 = find_similar_movie_folders_by_name(str(self.movies_dir), "Inception")
        self.assertEqual([item["relative_path"] for item in sim_l2], ["Action/Inception Bonus (2010)"])

        new_l2.rmdir()
        st_genre = os.stat(genre_dir)
        os.utime(genre_dir, ns=(st_genre.st_atime_ns, st_genre.st_mtime_ns + 2_000_000_000))
        self.assertEqual(
            (os.stat(self.movies_dir).st_mtime_ns, os.stat(self.movies_dir).st_ino),
            root_sig_before,
        )
        self.assertEqual(find_similar_movie_folders_by_name(str(self.movies_dir), "Inception"), [])

        read_calls = []
        orig_read = st_mod.read_nfo_metadata

        def _counting_read(path):
            read_calls.append(path)
            return orig_read(path)

        # (3) In-place-ID-Update auf bestehender NFO (gleiche st_ino, geänderter Inhalt/mtime_ns)
        orig_b_stat = os.stat(nfo_b)
        with open(nfo_b, "w", encoding="utf-8") as fh:
            fh.write("<movie><tmdbid>8888</tmdbid></movie>")
        os.utime(nfo_b, ns=(orig_b_stat.st_atime_ns, orig_b_stat.st_mtime_ns + 1_000_000_000))
        self.assertEqual(os.stat(nfo_b).st_ino, orig_b_stat.st_ino)

        invalidate_similar_titles_cache()
        with patch("gui.core.similar_titles.read_nfo_metadata", side_effect=_counting_read):
            self.assertEqual(
                find_movie_folders_by_id(str(self.movies_dir), "tmdb", "8888"),
                [{"folder": "Film B", "relative_path": "Film B"}],
            )
            self.assertEqual(read_calls, [str(nfo_b)])

        # (4) Atomarer os.replace mit identischer Dateigröße und identischer mtime_ns -> st_ino ändert sich!
        orig_a_stat = os.stat(nfo_a)
        tmp_nfo = nfo_a.parent / ".movie.nfo.tmp"
        new_content = "<movie><tmdbid>9999</tmdbid></movie>"
        self.assertEqual(len(new_content), orig_a_stat.st_size)
        tmp_nfo.write_text(new_content, encoding="utf-8")
        os.utime(tmp_nfo, ns=(orig_a_stat.st_atime_ns, orig_a_stat.st_mtime_ns))
        os.replace(tmp_nfo, nfo_a)
        self.assertNotEqual(os.stat(nfo_a).st_ino, orig_a_stat.st_ino)

        invalidate_similar_titles_cache()
        read_calls.clear()
        with patch("gui.core.similar_titles.read_nfo_metadata", side_effect=_counting_read):
            self.assertEqual(
                find_movie_folders_by_id(str(self.movies_dir), "tmdb", "9999"),
                [{"folder": "Film A", "relative_path": "Film A"}],
            )
            # Nur die ersetzte NFO wurde neu gelesen, Nachbar-NFOs (Film B, Genre Film 1) blieben im Cache
            self.assertEqual(read_calls, [str(nfo_a)])

    def test_ak2_stat_oserror_not_cached_and_logs_preserved_on_hit(self):
        """AK2: OSError bei os.stat(nfo_path) wird nicht gecacht und loggt; Outcome-Logs bleiben auf Cache-Hit erhalten."""
        nfo_ok = _write_nfo(self.movies_dir / "Good Film", "<movie><tmdbid>555</tmdbid></movie>")
        _write_nfo(self.movies_dir / "Broken Film", "<<<invalid>>>")
        _write_nfo(self.movies_dir / "Tvdb Film", "<movie><tvdbid>555</tvdbid></movie>")

        orig_stat = os.stat

        def _failing_nfo_stat(path, *args, **kwargs):
            if str(path) == str(nfo_ok):
                raise PermissionError("simulated permission denied")
            return orig_stat(path, *args, **kwargs)

        logs_first = []
        with (
            patch("gui.core.similar_titles.os.stat", side_effect=_failing_nfo_stat),
            patch("gui.core.similar_titles.log_message", side_effect=logs_first.append),
        ):
            self.assertEqual(find_movie_folders_by_id(str(self.movies_dir), "tmdb", "555"), [])

        self.assertNotIn(str(nfo_ok), st_mod._nfo_id_cache)
        self.assertTrue(any("NFO leer oder nicht lesbar" in msg and str(nfo_ok) in msg for msg in logs_first))

        # Sobald os.stat wieder gelingt, wird Good Film gefunden; Broken & Tvdb bleiben gecacht UND loggen weiter
        logs_second = []
        read_calls = []
        orig_read = st_mod.read_nfo_metadata

        def _counting_read(path):
            read_calls.append(path)
            return orig_read(path)

        with (
            patch("gui.core.similar_titles.read_nfo_metadata", side_effect=_counting_read),
            patch("gui.core.similar_titles.log_message", side_effect=logs_second.append),
        ):
            self.assertEqual(
                find_movie_folders_by_id(str(self.movies_dir), "tmdb", "555"),
                [{"folder": "Good Film", "relative_path": "Good Film"}],
            )
        self.assertEqual(read_calls, [str(nfo_ok)])
        self.assertTrue(any("Broken Film" in msg for msg in logs_second))
        self.assertTrue(any("nicht in TMDb-Whitelist" in msg for msg in logs_second))

    def test_ak2_process_worker_and_nas_fix_invalidate_cache(self):
        """AK2: process_worker und NAS-Schreibpfade (health-fix, nas-renamer) invalidieren den Snapshot-Cache."""
        import gui.core.persistence as persistence
        import gui.core.utils as core_utils
        import gui.workers.processor as processor
        from gui.main import app

        movie_dir = self.movies_dir / "Matrix Alt"
        _write_nfo(movie_dir, "<movie><tmdbid>603</tmdbid></movie>")
        find_similar_movie_folders_by_name(str(self.movies_dir), "Matrix")
        self.assertIn(os.path.abspath(str(self.movies_dir)), st_mod._category_snapshots)

        with patch.object(processor, "_process_worker_body", side_effect=RuntimeError("boom")):
            with self.assertRaises(RuntimeError):
                processor.process_worker({})
        self.assertEqual(st_mod._category_snapshots, {})

        # NAS-Health-Fix (rename_folder) und NAS-Renamer-Apply invalidieren ebenfalls
        tmp_path = Path(self.temp_dir.name)
        env_patch = patch.dict(
            os.environ,
            {
                "MW_SETTINGS_FILE": str(tmp_path / "settings.json"),
                "MW_JOBS_STATE_FILE": str(tmp_path / "jobs_state.json"),
                "MW_ENV_FILE": str(tmp_path / ".env"),
                "MW_DATA_DIR": str(tmp_path),
                "FLASK_SECRET_KEY": "test-secret-cache-invalidation",
            },
        )
        with (
            env_patch,
            patch.object(persistence, "_cached_settings", None),
            patch.object(persistence, "_cached_settings_path", None),
            patch.object(persistence, "_MOCK_SETTINGS", None),
            patch.object(core_utils, "_MOCK_SETTINGS", None),
            patch.dict(app.config, {"TESTING": True, "SECRET_KEY": "test-secret-cache-invalidation"}),
        ):
            persistence.save_settings(
                {
                    "nas_root": str(tmp_path),
                    "sync_categories": [{"id": "1", "name": "Filme", "nas_sub": "/Filme"}],
                }
            )
            persistence.set_password("pw")
            client = app.test_client()
            self.assertEqual(client.post("/api/auth/login", json={"password": "pw"}).status_code, 200)
            csrf = client.get_cookie("mw_csrf_token").value

            find_similar_movie_folders_by_name(str(self.movies_dir), "Matrix")
            self.assertIn(os.path.abspath(str(self.movies_dir)), st_mod._category_snapshots)
            res = client.post(
                "/api/nas/health-fix",
                json={"action": "rename_folder", "path": str(movie_dir), "new_name": "Matrix (1999)"},
                headers={"X-CSRF-Token": csrf},
            )
            self.assertEqual(res.status_code, 200)
            self.assertEqual(st_mod._category_snapshots, {})

            find_similar_movie_folders_by_name(str(self.movies_dir), "Matrix")
            self.assertIn(os.path.abspath(str(self.movies_dir)), st_mod._category_snapshots)
            with patch("gui.core.nas_renamer.apply_renames", return_value={"status": "ok"}):
                res_ren = client.post(
                    "/api/nas-renamer/apply",
                    json={"destination_id": "1", "folder_name": "Matrix (1999)", "rename_plan": [{"old": "a", "new": "b"}]},
                    headers={"X-CSRF-Token": csrf},
                )
            self.assertEqual(res_ren.status_code, 200)
            self.assertEqual(st_mod._category_snapshots, {})

    def test_ak3_single_flight_deduplication_and_generation_guard(self):
        """AK3: Parallele Scans teilen einen Durchlauf; parallele Invalidierung verhindert veralteten Snapshot."""
        (self.movies_dir / "Dune (2021)").mkdir()
        norm_root = os.path.abspath(str(self.movies_dir))

        scan_started = threading.Event()
        allow_finish = threading.Event()
        root_scan_count = 0
        count_lock = threading.Lock()
        orig_scandir = os.scandir

        def _gated_scandir(path):
            nonlocal root_scan_count
            if os.path.abspath(str(path)) == norm_root:
                with count_lock:
                    root_scan_count += 1
                scan_started.set()
                allow_finish.wait(timeout=5.0)
            return orig_scandir(path)

        results = []
        errors = []

        def _worker():
            try:
                results.append(find_similar_movie_folders_by_name(str(self.movies_dir), "Dune"))
            except Exception as exc:
                errors.append(exc)

        # (a) Aktives Single-Flight-Joining bei gleicher Generation (deterministisch per Event, kein Sleep)
        follower_waiting = threading.Event()
        with patch("gui.core.similar_titles.os.scandir", side_effect=_gated_scandir):
            t1 = threading.Thread(target=_worker)
            t2 = threading.Thread(target=_worker)
            t1.start()
            self.assertTrue(scan_started.wait(timeout=5.0))
            with st_mod._cache_lock:
                active_inflight = st_mod._inflight_scans[(st_mod._index_generation, norm_root)]
            orig_event_wait = active_inflight["event"].wait

            def _notifying_wait(*args, **kwargs):
                follower_waiting.set()
                return orig_event_wait(*args, **kwargs)

            active_inflight["event"].wait = _notifying_wait
            t2.start()
            self.assertTrue(follower_waiting.wait(timeout=5.0))
            allow_finish.set()
            t1.join(timeout=5.0)
            t2.join(timeout=5.0)

        self.assertEqual(errors, [])
        self.assertEqual(len(results), 2)
        self.assertEqual(root_scan_count, 1)
        self.assertEqual([r[0]["folder"] for r in results], ["Dune (2021)", "Dune (2021)"])

        # (b) Generation-Guard: Invalidierung während laufendem Scan verhindert Snapshot-Ablage
        clear_similar_titles_cache()
        scan_started.clear()
        allow_finish.clear()

        def _invalidated_scandir(path):
            if os.path.abspath(str(path)) == norm_root:
                scan_started.set()
                allow_finish.wait(timeout=5.0)
            return orig_scandir(path)

        leader_result = []
        with patch("gui.core.similar_titles.os.scandir", side_effect=_invalidated_scandir):
            leader = threading.Thread(
                target=lambda: leader_result.append(
                    find_similar_movie_folders_by_name(str(self.movies_dir), "Dune")
                )
            )
            leader.start()
            self.assertTrue(scan_started.wait(timeout=5.0))
            # Während Scan läuft: neuer Ordner + Invalidierung
            (self.movies_dir / "Dune Part Two (2024)").mkdir()
            invalidate_similar_titles_cache()
            allow_finish.set()
            leader.join(timeout=5.0)

        # Veralteter Scan darf keinen Snapshot abgelegt haben
        self.assertNotIn(norm_root, st_mod._category_snapshots)
        fresh = find_similar_movie_folders_by_name(str(self.movies_dir), "Dune")
        self.assertEqual(
            [item["folder"] for item in fresh],
            ["Dune (2021)", "Dune Part Two (2024)"],
        )

    def test_ak3_post_snapshot_miss_race_reuses_published_snapshot(self):
        """AK3: Nach Snapshot-Miss pausierter Thread nutzt inzwischen veröffentlichten Snapshot statt 2. Scan."""
        norm_root = os.path.abspath(str(self.movies_dir))
        genre_dir = self.movies_dir / "SciFi"
        (genre_dir / "Dune Classic (1984)").mkdir(parents=True, exist_ok=True)
        # Warm-Up erstellt Snapshot snap1 mit genre_sigs[SciFi]
        find_similar_movie_folders_by_name(str(self.movies_dir), "Dune")

        # Ebene-2-Änderung macht snap1 über genre_sigs ungültig, Root-Signatur bleibt unverändert
        (genre_dir / "Dune Messiah (2026)").mkdir()
        st_genre = os.stat(genre_dir)
        os.utime(genre_dir, ns=(st_genre.st_atime_ns, st_genre.st_mtime_ns + 1_000_000_000))

        race_root_scans = 0
        count_lock = threading.Lock()
        late_paused_on_genre_stat = threading.Event()
        leader_finished = threading.Event()
        late_results = []
        late_errors = []
        norm_genre = os.path.abspath(str(genre_dir))
        orig_scandir = os.scandir
        orig_stat = os.stat
        late_paused_once = False

        def _counting_scandir(path):
            nonlocal race_root_scans
            if os.path.abspath(str(path)) == norm_root:
                with count_lock:
                    race_root_scans += 1
            return orig_scandir(path)

        def _gating_stat(path, *args, **kwargs):
            nonlocal late_paused_once
            res = orig_stat(path, *args, **kwargs)
            if (
                threading.current_thread().name == "late-snapshot-miss-thread"
                and os.path.abspath(str(path)) == norm_genre
                and not late_paused_once
            ):
                late_paused_once = True
                late_paused_on_genre_stat.set()
                leader_finished.wait(timeout=5.0)
            return res

        def _late_worker():
            try:
                late_results.append(find_similar_movie_folders_by_name(str(self.movies_dir), "Dune"))
            except Exception as exc:
                late_errors.append(exc)

        with (
            patch("gui.core.similar_titles.os.scandir", side_effect=_counting_scandir),
            patch("gui.core.similar_titles.os.stat", side_effect=_gating_stat),
        ):
            late_thread = threading.Thread(target=_late_worker, name="late-snapshot-miss-thread")
            late_thread.start()
            # Warten bis late_thread snap1 geprüft und einen Genre-Mismatch festgestellt hat (vor Leader-Registrierung)
            self.assertTrue(late_paused_on_genre_stat.wait(timeout=5.0))
            # Anderer Thread schließt vollständigen Scan ab, speichert snap2 und leert _inflight_scans
            leader_res = find_similar_movie_folders_by_name(str(self.movies_dir), "Dune")
            self.assertEqual(race_root_scans, 1)
            self.assertEqual(st_mod._inflight_scans, {})
            # Erst jetzt darf late_thread weiterlaufen
            leader_finished.set()
            late_thread.join(timeout=5.0)

        self.assertEqual(late_errors, [])
        self.assertEqual(race_root_scans, 1)
        self.assertEqual(len(late_results), 1)
        expected_rel_paths = [item["relative_path"] for item in leader_res]
        self.assertIn("SciFi/Dune Messiah (2026)", expected_rel_paths)
        self.assertEqual([item["relative_path"] for item in late_results[0]], expected_rel_paths)


if __name__ == "__main__":
    unittest.main()
