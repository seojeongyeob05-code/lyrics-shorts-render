import contextlib
import io
import json
import os
import shutil
import subprocess
import tempfile
import unittest
from unittest import mock

from shorts import autosync, cli, lrc

HAVE_FFMPEG = shutil.which("ffmpeg") and shutil.which("ffprobe")


def fake_transcribe(path, model, language):
    """'가나다'를 1초, '라마바'를 3초에 부른 것처럼."""
    return [{"start": 1.0, "end": 1.6, "word": "가나다"}, {"start": 3.0, "end": 3.6, "word": "라마바"}]


class MakeLrcTest(unittest.TestCase):
    def test_lrc_with_subs_and_meta(self):
        text, missing = autosync.make_lrc("x.mp3", ["가나다", "라마바"], [["ga na da", "ra ma ba"]],
                                          title="T", transcribe_fn=fake_transcribe)
        ly = lrc.parse(text, duration=5)
        self.assertEqual(missing, [])
        self.assertEqual([(ln.start, ln.text, ln.subs) for ln in ly.lines],
                         [(1.0, "가나다", ("ga na da",)), (3.0, "라마바", ("ra ma ba",))])
        self.assertEqual(ly.meta["ti"], "T")

    def test_sub_line_count_must_match(self):
        with self.assertRaises(ValueError):
            autosync.make_lrc("x.mp3", ["a", "b"], [["only one"]], transcribe_fn=fake_transcribe)


@unittest.skipUnless(HAVE_FFMPEG, "ffmpeg 없음")
class MakeCommandTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.dir)
        self.audio = os.path.join(self.dir, "song.m4a")
        subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "sine=duration=5",
                        "-c:a", "aac", self.audio], check=True)
        self.lyrics = os.path.join(self.dir, "lyrics.txt")
        with open(self.lyrics, "w") as f:
            f.write("가나다\n\n라마바\n")
        self.ko = os.path.join(self.dir, "ko.txt")
        with open(self.ko, "w") as f:
            f.write("뜻 하나\n뜻 둘\n")

    def run_make(self, *extra):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            cli.main(["make", self.audio, self.lyrics, "--sub", self.ko, "--style", "modern",
                      "--title", "곡", "--start", "0.5", "--duration", "3", "--preview", *extra])
        return out.getvalue()

    def test_one_command_makes_lrc_project_and_video(self):
        with mock.patch.object(autosync, "transcribe", side_effect=fake_transcribe) as t:
            msg = self.run_make()
            self.assertEqual(t.call_count, 1)
            msg2 = self.run_make()  # 두 번째는 만들어 둔 LRC를 그대로 씀
            self.assertEqual(t.call_count, 1)
            self.assertIn("그대로 씀", msg2)
            self.run_make("--resync")
            self.assertEqual(t.call_count, 2)
        stem = os.path.join(self.dir, "song")
        ly = lrc.load(stem + ".lrc")
        self.assertEqual(ly.lines[0].subs, ("뜻 하나",))
        with open(stem + ".json") as f:
            project = json.load(f)
        self.assertEqual(project, {"lyrics": "song.lrc", "audio": "song.m4a", "style": "modern",
                                   "title": "곡", "start": "0.5", "duration": "3"})
        self.assertTrue(os.path.getsize(stem + ".preview.mp4") > 0)
        self.assertIn("python3 -m shorts render", msg)

    def test_max_mb_and_audio_fade_go_into_project(self):
        with mock.patch.object(autosync, "transcribe", side_effect=fake_transcribe):
            msg = self.run_make("--max-mb", "5", "--audio-fade", "0", "--thumb")
        with open(os.path.join(self.dir, "song.json")) as f:
            project = json.load(f)
        self.assertEqual((project["max_mb"], project["audio_fade"], project["thumb"]), (5, 0, True))
        self.assertTrue(os.path.exists(os.path.join(self.dir, "song.preview.jpg")))  # 렌더에도 적용
        self.assertIn("그대로 올릴 수 있어요", msg)  # 렌더에도 적용됨

    def test_auto_style_is_saved_as_resolved_value(self):
        from PIL import Image
        bg = os.path.join(self.dir, "bg.png")
        Image.new("RGB", (200, 360), (250, 250, 250)).save(bg)
        with mock.patch.object(autosync, "transcribe", side_effect=fake_transcribe), \
                mock.patch.object(cli, "AUTO_BASE", "default"):
            msg = self.run_make("--style", "auto", "--bg", bg)
        with open(os.path.join(self.dir, "song.json")) as f:
            project = json.load(f)
        self.assertEqual(project["style"]["extends"], "default")  # "auto"가 아니라 고른 결과
        self.assertIn("bg_dim", project["style"])
        self.assertIn("--style auto →", msg)


if __name__ == "__main__":
    unittest.main()
