import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import netease_bridge


class NeteaseBridgeTestCase(unittest.TestCase):
    def test_merge_lyrics_builds_one_canonical_document(self):
        merged = netease_bridge.merge_lyrics_single_file(
            "[00:01.00]歌\n[00:02.00]次",
            "[00:01.10]song",
            "[00:01.00]uta",
        )

        self.assertEqual(len(merged), 2)
        self.assertEqual(merged[0]["translation"], "song")
        self.assertEqual(merged[0]["roman"], "uta")
        self.assertEqual(merged[1]["translation"], "")

    def test_safe_name_uses_the_same_canonical_rules_as_the_web_app(self):
        self.assertEqual(netease_bridge.safe_name("  A：B  "), "A_B")
        with self.assertRaises(ValueError):
            netease_bridge.safe_name("../")

    def test_json_save_replaces_the_document_without_leaving_temp_files(self):
        with tempfile.TemporaryDirectory() as directory:
            target = Path(directory) / "song.json"
            netease_bridge.json_save(target, [{"time": 1}])
            netease_bridge.json_save(target, [{"time": 2}])

            self.assertIn('"time": 2', target.read_text(encoding="utf-8"))
            self.assertEqual(list(Path(directory).glob("*.tmp")), [])

    def test_playlist_input_accepts_netease_links_and_rejects_other_hosts(self):
        inputs = [
            "12345",
            "https://music.163.com/playlist?id=12345&userid=7",
            "https://music.163.com/#/playlist?id=12345",
            "https://y.music.163.com/m/playlist?id=12345",
            "https://music.163.com/playlist/12345",
        ]
        for value in inputs:
            self.assertEqual(netease_bridge.playlist_id_from_input(value), "12345")
        for value in ["https://evil.example/playlist?id=12345", "https://music.163.com/song?id=12345", "abc"]:
            with self.assertRaises(ValueError):
                netease_bridge.playlist_id_from_input(value)

    def test_resolve_playlist_fetches_missing_details_in_order_and_deduplicates_ids(self):
        def fake_ncm(path, params):
            if path == "/playlist/detail":
                return {"playlist": {"name": "练习", "trackIds": [{"id": 1}, {"id": 2}, {"id": 1}],
                                     "tracks": [{"id": 1, "name": "一", "ar": [{"name": "歌手"}], "al": {"name": "专辑"}}]}}
            self.assertEqual(path, "/song/detail")
            self.assertEqual(params["ids"], "2")
            return {"songs": [{"id": 2, "name": "二", "ar": [{"name": "歌手二"}], "al": {"name": "专辑二"}}]}

        with patch.object(netease_bridge, "ncm_request", side_effect=fake_ncm) as request:
            playlist = netease_bridge.resolve_playlist("https://music.163.com/#/playlist?id=99")
        self.assertEqual(playlist["id"], "99")
        self.assertEqual([song["id"] for song in playlist["songs"]], [1, 2])
        self.assertEqual(playlist["songs"][1]["artist"], "歌手二")
        self.assertEqual(request.call_count, 2)

    def test_missing_playlist_details_are_reported_as_failed_tracks(self):
        def fake_ncm(path, params):
            if path == "/playlist/detail":
                return {"playlist": {"name": "不完整", "trackIds": [{"id": 8}], "tracks": []}}
            raise RuntimeError("details unavailable")
        with patch.object(netease_bridge, "ncm_request", side_effect=fake_ncm):
            playlist = netease_bridge.resolve_playlist("8")
        self.assertEqual((playlist["total"], playlist["unavailable"]), (1, 1))
        self.assertTrue(playlist["songs"][0]["unavailable"])

    def test_batch_reuses_real_download_and_lyric_merge_then_continues_on_failure(self):
        songs = [{"id": 1, "name": "同名", "artist": "甲", "album": "A"},
                 {"id": 2, "name": "失败", "artist": "乙", "album": "B"}]
        def fake_ncm(path, params):
            if path == "/lyric/new":
                return {"lrc": {"lyric": "[00:01.00]歌"},
                        "tlyric": {"lyric": "[00:01.00]song"},
                        "romalrc": {"lyric": "[00:01.00]uta"}}
            return {}

        with tempfile.TemporaryDirectory() as directory:
            folder = Path(directory)
            (folder / "同名.mp3").write_bytes(b"audio")
            netease_bridge.json_save(folder / "同名.json", {"source": {"provider": "netease", "song_id": "1"}})
            original_download = netease_bridge.download_song
            with patch.object(netease_bridge, "SONG_DIR", folder), \
                 patch.object(netease_bridge, "PLAYLIST_JOBS_PATH", folder / "jobs.json"), \
                 patch.object(netease_bridge, "playlist_jobs", {"job": {"status": "queued", "results": []}}), \
                 patch.object(netease_bridge, "ncm_request", side_effect=fake_ncm), \
                 patch.object(netease_bridge, "download_song", wraps=original_download) as download:
                netease_bridge.run_playlist_import("job", songs, "exhigh")
                job = netease_bridge.playlist_job_snapshot("job")
                document = json.loads((folder / "同名.json").read_text(encoding="utf-8"))
                self.assertEqual(download.call_count, 2)
                self.assertEqual(job["status"], "completed")
                self.assertEqual((job["completed"], job["skipped"], job["failed"]), (2, 1, 1))
                self.assertTrue(job["results"][0]["lyrics_saved"])
                self.assertEqual(document["lyrics"][0]["translation"], "song")
                self.assertEqual(document["lyrics"][0]["roman"], "uta")
                self.assertEqual(json.loads((folder / "jobs.json").read_text())["job"]["status"], "completed")

    def test_unfinished_batch_is_marked_interrupted_after_restart(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "jobs.json"
            netease_bridge.json_save(path, {"old": {"status": "running", "completed": 1}})
            with patch.object(netease_bridge, "PLAYLIST_JOBS_PATH", path):
                jobs = netease_bridge.load_playlist_jobs()
            self.assertEqual(jobs["old"]["status"], "interrupted")
            self.assertEqual(json.loads(path.read_text())["old"]["completed"], 1)

    def test_playlist_storage_keeps_distinct_source_ids_apart(self):
        with tempfile.TemporaryDirectory() as directory:
            with patch.object(netease_bridge, "SONG_DIR", Path(directory)):
                netease_bridge.json_save(Path(directory) / "同名.json", {"source": {"provider": "netease", "song_id": "1"}})
                self.assertEqual(netease_bridge.storage_name_for_playlist_song({"id": 1, "name": "同名"}), "同名")
                self.assertEqual(netease_bridge.storage_name_for_playlist_song({"id": 2, "name": "同名"}), "同名 (2)")

    def test_download_refreshes_song_metadata_in_the_canonical_document(self):
        with tempfile.TemporaryDirectory() as directory:
            original_song_dir = netease_bridge.SONG_DIR
            netease_bridge.SONG_DIR = Path(directory)
            try:
                (netease_bridge.SONG_DIR / "Demo.mp3").write_bytes(b"audio")
                netease_bridge.json_save(
                    netease_bridge.SONG_DIR / "Demo.json",
                    [{"time": 1, "original_html": "line"}],
                )
                with patch.object(netease_bridge, "ncm_request", side_effect=RuntimeError("offline")):
                    result = netease_bridge.download_song("42", "Demo", "Singer", "exhigh", "Album")

                document = json.loads((netease_bridge.SONG_DIR / "Demo.json").read_text(encoding="utf-8"))
                self.assertEqual(result["artists"], ["Singer"])
                self.assertEqual(document["title"], "Demo")
                self.assertEqual(document["artists"], ["Singer"])
                self.assertEqual(document["album"], "Album")
                self.assertEqual(document["source"]["song_id"], "42")
            finally:
                netease_bridge.SONG_DIR = original_song_dir


if __name__ == "__main__":
    unittest.main()
