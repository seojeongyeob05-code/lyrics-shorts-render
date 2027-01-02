"""tools/project-editor.html(곡 설정 만들기 화면)을 Chromium으로 돌려 본다. node+playwright 없으면 건너뜀."""
import json
import os
import shutil
import subprocess
import tempfile
import unittest

from shorts import project, styles

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class ProjectEditorTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if not shutil.which("node") or subprocess.run(["node", "-e", "require('playwright')"],
                                                      capture_output=True).returncode:
            raise unittest.SkipTest("node + playwright 없음")
        cls.dir = tempfile.mkdtemp()
        out = os.path.join(cls.dir, "out.json")
        run = subprocess.run(["node", os.path.join(ROOT, "tests", "project_editor_check.js"),
                              os.path.join(ROOT, "tools", "project-editor.html"), out],
                             capture_output=True, text=True, timeout=120)
        if run.returncode:
            raise AssertionError(run.stderr)
        with open(out) as f:
            cls.r = json.load(f)

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.dir, ignore_errors=True)

    def test_page_ok_on_phone(self):
        self.assertEqual(self.r["errors"], [])
        self.assertFalse(self.r["overflowX"])

    def test_preset_list_matches_repository(self):
        self.assertEqual(self.r["presets"], styles.list_presets())

    def test_filled_form_is_a_valid_project(self):
        p = self.r["full"]
        self.assertEqual(p, {"lyrics": "노래.lrc", "audio": "노래.mp3", "bg": "배경.mp4",
                             "start": ["0:45", "1:30"], "duration": 20, "thumb": True,
                             "style": {"extends": "modern", "font_size": 70, "transition": "slide",
                                       "visualizer": True, "show_next": False}})
        # 실제로 shorts가 읽을 수 있는지: 파일을 만들어 두고 불러 본다
        for name in ("노래.lrc", "노래.mp3", "배경.mp4"):
            open(os.path.join(self.dir, name), "w").close()
        path = os.path.join(self.dir, "노래.json")
        with open(path, "w", encoding="utf-8") as f:
            json.dump(p, f, ensure_ascii=False)
        loaded = project.load_project(path)
        self.assertEqual(loaded["start"], [45, 90])
        st = styles.style_from_dict(loaded["style"], self.dir)
        self.assertEqual((st.font_size, st.transition, st.show_next), (70, "slide", False))
        self.assertTrue(self.r["fullDownloadEnabled"])

    def test_validation(self):
        self.assertTrue(self.r["emptyDownloadDisabled"])
        self.assertIn("형식", self.r["badTimeError"])
        self.assertTrue(self.r["badTimeDisabled"])

    def test_preset_only_and_round_trip_and_load(self):
        self.assertEqual(self.r["presetOnly"], {"lyrics": "a.lrc", "style": "neon"})
        self.assertTrue(self.r["roundTrip"])
        self.assertEqual(self.r["thumb"], [{"lyrics": "a.lrc", "thumb": True}, {"lyrics": "a.lrc"}, True, False])
        self.assertEqual(self.r["auto"], [{"lyrics": "a.lrc", "style": "auto"},
                                          {"lyrics": "a.lrc", "style": {"extends": "auto", "font_size": 90}},
                                          "auto", True])
        self.assertEqual(self.r["loaded"], {"lyrics": "x.lrc", "start": "0:10",
                                            "style": {"extends": "warm", "text_color": "#FFE066",
                                                      "reveal": "typewriter"}})
        self.assertEqual(self.r["loadedName"], "load")

    def test_max_rows(self):
        m = self.r["maxRows"]
        self.assertEqual(m["p"], {"lyrics": "a.lrc", "style": {"extends": "modern", "max_rows": 2}})
        self.assertEqual(m["off"]["style"], {"extends": "default", "max_rows": 0})
        self.assertEqual(styles.style_from_dict(m["p"]["style"], ".").max_rows, 2)
        self.assertEqual((m["back"], m["ignored"]), ("2", ""))

    def test_audio_fade(self):
        f = self.r["fade"]
        self.assertEqual(f["p"], {"lyrics": "a.lrc", "audio_fade": 0})  # 0(끔)도 저장
        self.assertEqual((f["big"], f["back"], f["none"]), (10, "2.5", False))

    def test_max_mb(self):
        self.assertEqual(self.r["maxMb"], {"p": 2.9, "zero": False, "back": "2.9"})


if __name__ == "__main__":
    unittest.main()
