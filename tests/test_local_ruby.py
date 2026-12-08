import copy
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import web_app


class LocalRubyApiTestCase(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        root = Path(self.temporary.name)
        self.paths = {key: getattr(web_app, key) for key in ("SONG_DIR", "SETTINGS_PATH", "JOBS_PATH")}
        web_app.SONG_DIR = root / "songs"
        web_app.SONG_DIR.mkdir()
        web_app.SETTINGS_PATH = root / "settings.local.json"
        web_app.JOBS_PATH = root / "lyrics_jobs.json"
        web_app.app.config.update(TESTING=True)
        self.client = web_app.app.test_client()
        self.document = {
            "schema_version": 1, "title": "歌の名前", "artists": ["歌手 A", "歌手 B"],
            "album": "アルバム", "source": {"provider": "netease", "song_id": "42"},
            "lyrics": [{"time": 1.25, "original_html": "以前", "translation": "旧译文", "roman": "izen"}],
        }
        self.workspace = {
            "song_name": "Demo", "artist": "different artist", "source": {"provider": "other"},
            "original_lrc": "[00:01.25]君 & 私\n[00:03.00]未来へ",
            "translation_lrc": "[00:01.25]你和我\n[00:03.00]走向未来",
            "roman_lrc": "[00:01.25]kimi & watashi",
            "line_rows": [
                {"index": 0, "time": 1.25, "original": "君 & 私", "translation": "你和我", "roman": "kimi & watashi"},
                {"index": 1, "time": 3.0, "original": "未来へ", "translation": "走向未来", "roman": ""},
            ],
            "generated_lyrics": [], "status": "draft",
        }
        self.document_path = web_app.SONG_DIR / "Demo.json"
        self.workspace_path = web_app.SONG_DIR / "Demo.lyrics_source.json"
        web_app.atomic_write_json(self.document_path, self.document)
        web_app.atomic_write_json(self.workspace_path, self.workspace)
        self.payload = {key: self.workspace[key] for key in ("original_lrc", "translation_lrc", "roman_lrc")}
        self.payload["lyrics"] = [
            {"time": 1.25, "original_html": "<ruby>君<rt>きみ</rt></ruby> &amp; <ruby>私<rt>わたし</rt></ruby>",
             "translation": "tampered", "roman": "tampered"},
            {"time": 3, "original_html": "未来へ", "translation": "tampered", "roman": "tampered"},
        ]

    def tearDown(self):
        for key, value in self.paths.items():
            setattr(web_app, key, value)
        self.temporary.cleanup()

    def apply(self, payload=None):
        return self.client.post("/api/lyrics-workspace/Demo/apply-local", json=self.payload if payload is None else payload)

    def read(self, path):
        return json.loads(path.read_text(encoding="utf-8"))

    def assert_no_write(self, document_before, workspace_before):
        self.assertEqual(self.document_path.read_bytes(), document_before)
        self.assertEqual(self.workspace_path.read_bytes(), workspace_before)

    def test_applies_without_key_or_network_and_preserves_song_metadata_and_source_fields(self):
        with patch.object(web_app, "OpenAI", side_effect=AssertionError("AI must not run")), \
                patch.object(web_app, "urlopen", side_effect=AssertionError("Network must not run")):
            response = self.apply()
        self.assertEqual(response.status_code, 200, response.get_json())
        workspace = response.get_json()
        self.assertEqual(workspace["generation_method"], "local")
        self.assertEqual(workspace["status"], "generated")
        document = self.read(self.document_path)
        self.assertEqual({k: v for k, v in document.items() if k != "lyrics"},
                         {k: v for k, v in self.document.items() if k != "lyrics"})
        expected = [
            {"time": source["time"], "original_html": incoming["original_html"],
             "translation": source["translation"], "roman": source["roman"]}
            for source, incoming in zip(self.workspace["line_rows"], self.payload["lyrics"])
        ]
        self.assertEqual(document["lyrics"], expected)
        self.assertEqual(workspace["generated_lyrics"], expected)
        self.assertFalse(web_app.SETTINGS_PATH.exists())
        self.assertFalse(web_app.JOBS_PATH.exists())

    def test_repeated_apply_keeps_entities_and_text_exact(self):
        self.assertEqual(self.apply().status_code, 200)
        self.assertEqual(self.apply().status_code, 200)
        self.assertEqual(self.read(self.document_path)["lyrics"][0]["original_html"], self.payload["lyrics"][0]["original_html"])

    def test_stale_or_missing_source_snapshot_is_rejected_without_writing(self):
        for field in ("original_lrc", "translation_lrc", "roman_lrc"):
            for missing in (False, True):
                with self.subTest(field=field, missing=missing):
                    payload = copy.deepcopy(self.payload)
                    if missing:
                        del payload[field]
                    else:
                        payload[field] += "\nchanged"
                    before = (self.document_path.read_bytes(), self.workspace_path.read_bytes())
                    response = self.apply(payload)
                    self.assertEqual(response.status_code, 409, response.get_json())
                    self.assert_no_write(*before)

    def test_unsafe_or_invalid_markup_is_rejected_without_writing(self):
        invalid = [
            '<ruby onclick="alert(1)">君<rt>きみ</rt></ruby> &amp; 私',
            '<ruby>君<rt><img src=x onerror=alert(1)></rt></ruby> &amp; 私',
            '<script>alert(1)</script>君 &amp; 私',
            '<!-- hidden -->君 &amp; 私',
            '<ruby>君<rt>きみ</ruby> &amp; 私',
            '<rt>きみ</rt>君 &amp; 私',
            '<ruby><ruby>君<rt>きみ</rt></ruby><rt>きみ</rt></ruby> &amp; 私',
        ]
        for original_html in invalid:
            with self.subTest(original_html=original_html):
                payload = copy.deepcopy(self.payload)
                payload["lyrics"][0]["original_html"] = original_html
                before = (self.document_path.read_bytes(), self.workspace_path.read_bytes())
                response = self.apply(payload)
                self.assertEqual(response.status_code, 400, response.get_json())
                self.assert_no_write(*before)

    def test_rewritten_whitespace_time_or_line_count_is_rejected_without_writing(self):
        for change in ("text", "space", "time", "nonfinite_time", "count", "wrong_type"):
            with self.subTest(change=change):
                payload = copy.deepcopy(self.payload)
                if change == "text":
                    payload["lyrics"][0]["original_html"] = "私 &amp; 君"
                elif change == "space":
                    payload["lyrics"][0]["original_html"] = "君&amp;私"
                elif change == "time":
                    payload["lyrics"][0]["time"] = 1.251
                elif change == "nonfinite_time":
                    payload["lyrics"][0]["time"] = float("nan")
                elif change == "count":
                    payload["lyrics"].pop()
                else:
                    payload["lyrics"][0] = "not a row"
                before = (self.document_path.read_bytes(), self.workspace_path.read_bytes())
                response = self.apply(payload)
                self.assertEqual(response.status_code, 400, response.get_json())
                self.assert_no_write(*before)

    def test_base_text_keeps_leading_and_trailing_space_and_literal_html(self):
        original = "  <君> & 私  "
        self.workspace["line_rows"][0]["original"] = original
        web_app.atomic_write_json(self.workspace_path, self.workspace)
        self.payload["lyrics"][0]["original_html"] = "  &lt;<ruby>君<rt>きみ</rt></ruby>&gt; &amp; 私  "
        response = self.apply()
        self.assertEqual(response.status_code, 200, response.get_json())
        self.assertEqual(self.read(self.document_path)["lyrics"][0]["original_html"], self.payload["lyrics"][0]["original_html"])

    def test_workspace_only_song_gets_canonical_document(self):
        self.document_path.unlink()
        response = self.apply()
        self.assertEqual(response.status_code, 200, response.get_json())
        document = self.read(self.document_path)
        self.assertEqual(document["title"], "Demo")
        self.assertEqual(document["artists"], ["different artist"])
        self.assertEqual(document["source"], self.workspace["source"])

    def test_canonical_song_read_does_not_run_legacy_ai_text_cleanup(self):
        original = "  未来へ - 次の旅  "
        self.workspace["line_rows"][1]["original"] = original
        self.workspace["line_rows"][1]["translation"] = "  面向未来 - 下一程  "
        web_app.atomic_write_json(self.workspace_path, self.workspace)
        self.payload["lyrics"][1]["original_html"] = original
        self.assertEqual(self.apply().status_code, 200)
        response = self.client.get("/api/songs/Demo")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()["lyrics"], self.read(self.document_path)["lyrics"])

    def test_missing_workspace_is_reported(self):
        self.workspace_path.unlink()
        response = self.apply()
        self.assertEqual(response.status_code, 404)
        self.assertEqual(self.read(self.document_path), self.document)

    def test_from_song_preserves_plain_base_entities_readings_and_millisecond_timestamps(self):
        self.document["lyrics"] = [{
            "time": 1.234,
            "original_html": "<ruby>君<rt>きみ</rt></ruby> &amp; 私",
            "translation": "你和我", "roman": "kimi & watashi",
        }]
        web_app.atomic_write_json(self.document_path, self.document)
        response = self.client.post("/api/lyrics-workspace/Demo/from-song", json={})
        self.assertEqual(response.status_code, 200)
        row = response.get_json()["line_rows"][0]
        self.assertEqual(row["original"], "君 & 私")
        self.assertEqual(row["time"], 1.234)
        self.assertEqual(row["translation"], "你和我")
        self.assertEqual(row["roman"], "kimi & watashi")

    def test_from_song_fresh_original_also_clears_absent_companion_sources(self):
        response = self.client.post("/api/lyrics-workspace/Demo/from-song", json={"original_lrc": "[00:01.234]新しい歌"})
        self.assertEqual(response.status_code, 200)
        workspace = response.get_json()
        self.assertEqual(workspace["original_lrc"], "[00:01.234]新しい歌")
        self.assertEqual(workspace["translation_lrc"], "")
        self.assertEqual(workspace["roman_lrc"], "")


if __name__ == "__main__":
    unittest.main()
