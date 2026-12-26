"""Unit tests for ROADMAP #126 E2: metadata_tags scan/detect, /api/process tag validation & processor NFO/Emby tagging."""

from __future__ import annotations

import os, tempfile, unittest
from unittest.mock import MagicMock, patch

import gui.core.emby_client as ec
import gui.core.emby_connector as ek
import gui.core.nfo_mutation as nm
import gui.core.persistence as ps
import gui.workers.processor as proc


class TestE2AK4WizardTagsPipeline(unittest.TestCase):
    def setUp(self):
        self.td = tempfile.TemporaryDirectory()
        d = os.path.realpath(self.td.name)
        env = {"MW_SETTINGS_FILE": f"{d}/settings.json", "MW_JOBS_STATE_FILE": f"{d}/jobs.json", "MW_ENV_FILE": f"{d}/.env", "MW_DATA_DIR": d, "MW_ACTION_LOG_FILE": f"{d}/log.jsonl", "FLASK_SECRET_KEY": "test-126-e2"}
        self.orig = {k: os.environ.get(k) for k in (*env, "EMBY_API_KEY")}
        os.environ.update(env); os.environ.pop("EMBY_API_KEY", None)
        ps._cached_settings = ps._cached_settings_path = ps._MOCK_SETTINGS = None
        self.inbox, self.outbox, self.nas = f"{d}/in", f"{d}/out", f"{d}/nas"
        for p in (self.inbox, self.outbox, f"{self.nas}/Filme", f"{self.nas}/Serien"): os.makedirs(p, exist_ok=True)
        ps.save_settings({"inbox_dir": self.inbox, "outbox_dir": self.outbox, "nas_root": self.nas, "media_server": "emby", "emby_enabled": False, "emby_url": "", "emby_allow_self_signed": False, "onboarded": True, "password_hash": "", "storage_targets": [{"id": "nas", "type": "nas", "root_path": self.nas, "enabled": True}], "sync_categories": [{"id": "1", "name": "Filme", "nas_sub": "/Filme", "targets": {"nas": "/Filme"}}, {"id": "2", "name": "Serien", "nas_sub": "/Serien", "targets": {"nas": "/Serien"}}]})
        from gui.main import app
        self.client = app.test_client()

    def tearDown(self):
        ek.cancel_emby_background_sync()
        for k, v in self.orig.items(): os.environ.pop(k, None) if v is None else os.environ.__setitem__(k, v)
        ps._cached_settings = ps._cached_settings_path = None
        self.td.cleanup()

    def _w(self, path: str, text: str) -> str:
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w", encoding="utf-8") as fh: fh.write(text)
        return path

    def test_scan_project_and_series_detect_return_metadata_tags(self):
        md = os.path.join(self.inbox, "Paddington (2014)")
        self._w(os.path.join(md, "Paddington (2014).mkv"), "vid")
        self._w(os.path.join(md, "movie.nfo"), '<?xml version="1.0" encoding="utf-8"?>\n<movie><title>Paddington</title><tmdbid>116149</tmdbid><tag>kind-leon</tag><tag>weihnachten</tag><actor><tag>nested</tag></actor></movie>\n')
        rm = self.client.get("/api/scan-project", query_string={"project": "Paddington (2014)"})
        self.assertEqual((rm.status_code, rm.get_json()["metadata_tags"]), (200, ["kind-leon", "weihnachten"]))

        sd = os.path.join(self.nas, "Serien", "Bluey")
        self._w(os.path.join(sd, "tvshow.nfo"), '<?xml version="1.0" encoding="utf-8"?>\n<tvshow><title>Bluey</title><mw_provider>tmdb_tv</mw_provider><mw_showid>82728</mw_showid><tag>kind-leon</tag><tag>fremd-tag</tag></tvshow>\n')
        with patch("gui.api.search_api.ensure_nas_mounted", return_value=True):
            det = self.client.get("/api/series/detect", query_string={"project_name": "Bluey", "nas_destination_id": "2"}).get_json()
            miss = self.client.get("/api/series/detect", query_string={"project_name": "UnbekanntXYZ", "nas_destination_id": "2"}).get_json()
        self.assertEqual((det["found"], det["metadata_tags"], miss["metadata_tags"]), (True, ["kind-leon", "fremd-tag"], []))

    def test_process_validates_sanitizes_and_rejects_bad_tags(self):
        import gui.api.queue_api as qapi
        cap = []
        with patch.object(qapi.job_queue, "put", side_effect=cap.append), patch("gui.core.jobs.create_job"):
            ok = self.client.post("/api/process", json={"media_type": "movie", "project_name": "T.mkv", "tags": [" kind-leon ", "KIND-LEON", "gast-ok", "  "], "nfo_overrides": {"movie": {"title": "T", "tags": ["weihnachten", "gast-ok"]}}})
            self.assertEqual((ok.status_code, cap[-1]["params"]["tags"], cap[-1]["params"]["nfo_overrides"]["movie"]["tags"]), (200, ["kind-leon", "gast-ok", "weihnachten"], ["kind-leon", "gast-ok", "weihnachten"]))
            for bad in ({"media_type": "movie", "tags": "str"}, {"media_type": "movie", "tags": [1]}, {"media_type": "movie", "tags": ["a\nb"]}, {"media_type": "movie", "tags": ["x" * 61]}, {"media_type": "tv", "nfo_overrides": {"show": {"tags": ["ok", "a\tb"]}}}):
                r = self.client.post("/api/process", json=bad)
                self.assertEqual((r.status_code, r.get_json().get("field")), (400, "tags"))

    def test_processor_movie_additive_nfo_and_series_nas_emby_sync(self):
        out_m, nas_m = os.path.join(self.outbox, "Filme", "Wall-E (2008)"), os.path.join(self.nas, "Filme", "Wall-E (2008)")
        out_nfo = self._w(os.path.join(out_m, "Wall-E (2008).nfo"), '<?xml version="1.0" encoding="utf-8"?>\n<movie><title>Wall-E</title><tag>manuell</tag></movie>\n')
        self._w(os.path.join(out_m, "Wall-E (2008).mkv"), "vid")
        logs = []

        def fake_rsync(src, dst, **kw):
            os.makedirs(dst, exist_ok=True)
            for fn in os.listdir(src):
                sp, dp = os.path.join(src, fn), os.path.join(dst, fn)
                if os.path.isfile(sp) and not os.path.exists(dp):
                    with open(sp, "rb") as rf, open(dp, "wb") as wf: wf.write(rf.read())
            return True

        with patch.object(proc, "run_rsync_with_progress", side_effect=fake_rsync), patch("gui.core.emby_connector.sync_media_item_with_emby_safe"), patch("gui.core.emby_connector.snapshot_profile_ids_for_nfo", return_value=set()):
            proc._handle_transfer_task({"type": "movie_nas_transfer", "target_id": "nas", "file_idx": 0, "dest_movie_dir_outbox": out_m, "dest_movie_dir_nas": nas_m, "final_filename": "Wall-E (2008).mkv", "clean_movie_name": "Wall-E (2008)", "outbox_nfo_path": out_nfo, "movie_overrides": {"title": "Wall-E", "tags": ["kind-leon"]}, "tags": ["kind-leon", "gast-ok"], "media_type": "movie", "title": "Wall-E"}, "t-m", {"nas": [0]}, {"nas": 0}, MagicMock(), 1, logs.append, lambda: None)
        self.assertEqual(nm.extract_nfo_tags(os.path.join(nas_m, "Wall-E (2008).nfo")), ["manuell", "kind-leon", "gast-ok"])

        # New series (nas_nfo_pre == False): additive tvshow.nfo only, no Emby add_item_tags, no season/ep NFOs
        out_sn, nas_sn = os.path.join(self.outbox, "Serien", "Neu"), os.path.join(self.nas, "Serien", "Neu")
        self._w(os.path.join(out_sn, "tvshow.nfo"), '<?xml version="1.0" encoding="utf-8"?>\n<tvshow><title>Neu</title></tvshow>\n')
        snfo = self._w(os.path.join(nas_sn, "Staffel 1", "season.nfo"), '<?xml version="1.0" encoding="utf-8"?>\n<season><seasonnumber>1</seasonnumber></season>\n')
        enfo = self._w(os.path.join(nas_sn, "Staffel 1", "Neu - S01E01.nfo"), '<?xml version="1.0" encoding="utf-8"?>\n<episodedetails><title>E1</title></episodedetails>\n')
        with patch.object(proc, "_sync_existing_series_tags_with_emby_safe") as mock_es, patch("gui.core.emby_connector.sync_media_item_with_emby_safe"), patch("gui.core.emby_connector.snapshot_profile_ids_for_nfo", return_value=set()):
            proc._handle_transfer_task({"type": "show_metadata_nas_transfer", "dest_show_dir_outbox": out_sn, "dest_show_dir_nas": nas_sn, "show_overrides": {"title": "Neu", "tags": ["kind-leon"]}, "tags": ["kind-leon"], "show_name": "Neu"}, "t-s1", {}, {}, MagicMock(), 1, logs.append, lambda: None)
            mock_es.assert_not_called()
        self.assertEqual((nm.extract_nfo_tags(os.path.join(nas_sn, "tvshow.nfo")), nm.extract_nfo_tags(snfo), nm.extract_nfo_tags(enfo)), (["kind-leon"], [], []))

        # Existing NAS series (nas_nfo_pre == True): additive tvshow.nfo + Emby add_item_tags w/ Read-back + offline non-blocking
        out_se, nas_se = os.path.join(self.outbox, "Serien", "Bluey"), os.path.join(self.nas, "Serien", "Bluey")
        self._w(os.path.join(out_se, "tvshow.nfo"), '<?xml version="1.0" encoding="utf-8"?>\n<tvshow><title>Bluey</title></tvshow>\n')
        self._w(os.path.join(nas_se, "tvshow.nfo"), '<?xml version="1.0" encoding="utf-8"?>\n<tvshow><title>Bluey</title><tag>alt-tag</tag></tvshow>\n')
        mc = MagicMock(spec=ek.EmbyConnector); mc.resolve_item.return_value = "emby-99"; mc.add_item_tags.return_value = {"ok": True, "verified": True, "tags": ["alt-tag", "kind-maya"]}
        logs.clear()
        with patch("gui.core.emby_connector.get_media_server_connector", return_value=mc), patch("gui.core.emby_connector.sync_media_item_with_emby_safe"), patch("gui.core.emby_connector.snapshot_profile_ids_for_nfo", return_value=set()):
            proc._handle_transfer_task({"type": "show_metadata_nas_transfer", "dest_show_dir_outbox": out_se, "dest_show_dir_nas": nas_se, "show_overrides": {"title": "Bluey", "tags": ["kind-maya"]}, "tags": ["kind-maya"], "show_name": "Bluey"}, "t-s2", {}, {}, MagicMock(), 1, logs.append, lambda: None)
        self.assertEqual(nm.extract_nfo_tags(os.path.join(nas_se, "tvshow.nfo")), ["alt-tag", "kind-maya"])
        mc.add_item_tags.assert_called_once_with("emby-99", ["kind-maya"])
        self.assertTrue(any("Read-back bestätigt" in m for m in logs))

        logs.clear(); mc.add_item_tags.side_effect = ec.EmbyConnectionError("down api_key=SECRET999")
        with patch("gui.core.emby_connector.get_media_server_connector", return_value=mc):
            res_off = proc._sync_existing_series_tags_with_emby_safe(os.path.join(nas_se, "tvshow.nfo"), ["kind-maya"], title="Bluey", log_fn=logs.append)
        self.assertFalse(res_off["ok"])
        self.assertTrue(any("non-blocking" in m for m in logs) and not any("SECRET999" in m for m in logs))


if __name__ == "__main__":
    unittest.main()
