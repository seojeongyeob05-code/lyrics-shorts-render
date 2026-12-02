import contextlib
import io
import os
import shutil
import subprocess
import tempfile
import unittest

from shorts import cli
from shorts.fit import fit, min_video_bps, plan, probe

HAVE_FFMPEG = shutil.which("ffmpeg") and shutil.which("ffprobe")


class PlanTest(unittest.TestCase):
    def test_short_clip_keeps_resolution(self):
        parts, w, h, vbps = plan(28.5, 1080, 1920, 2_900_000)
        self.assertEqual((parts, w, h), (1, 1080, 1920))
        self.assertAlmostEqual((vbps + 96_000) * 28.5 / 8, 2_900_000 * 0.96, delta=2000)

    def test_long_song_drops_resolution_then_splits(self):
        parts, w, h, vbps = plan(100, 1080, 1920, 2_900_000)
        self.assertEqual((parts, w, h), (1, 720, 1280))  # 1080은 글자가 깨질 만큼 낮아서
        parts, w, h, vbps = plan(212, 1080, 1920, 2_900_000)
        self.assertEqual((parts, w, h), (2, 720, 1280))
        self.assertGreaterEqual(vbps, min_video_bps(720, 1280))

    def test_no_audio_gets_all_bits(self):
        self.assertGreater(plan(30, 1080, 1920, 2_900_000, has_audio=False)[3],
                           plan(30, 1080, 1920, 2_900_000, has_audio=True)[3])


@unittest.skipUnless(HAVE_FFMPEG, "ffmpeg 없음")
class FitTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dir = tempfile.mkdtemp()
        cls.src = os.path.join(cls.dir, "big.mp4")
        # 잘 압축되지 않는 움직이는 무늬 + 소리, 작은 화면(테스트를 빠르게)
        subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "testsrc2=s=270x480:d=8:r=30",
                        "-f", "lavfi", "-i", "sine=d=8", "-c:v", "libx264", "-crf", "10",
                        "-c:a", "aac", "-shortest", cls.src], check=True)

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.dir)

    def test_single_file_under_limit(self):
        limit = 250_000
        self.assertGreater(os.path.getsize(self.src), limit)
        (out,) = fit(self.src, limit, os.path.join(self.dir, "one.mp4"))
        self.assertLessEqual(os.path.getsize(out), limit)
        dur, w, h, audio = probe(out)
        self.assertAlmostEqual(dur, 8, delta=0.3)
        self.assertTrue(audio)

    def test_split_when_too_small(self):
        limit = 90_000  # 8초를 한 파일에 넣기엔 너무 작음 → 조각
        outs = fit(self.src, limit, os.path.join(self.dir, "parts.mp4"))
        self.assertGreater(len(outs), 1)
        self.assertTrue(all(os.path.getsize(p) <= limit for p in outs))
        self.assertTrue(outs[0].endswith("parts.part1.mp4"))
        self.assertAlmostEqual(sum(probe(p)[0] for p in outs), 8, delta=0.5)

    def test_cli(self):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            cli.main(["fit", self.src, "--max-mb", "0.25", "-o", os.path.join(self.dir, "c.mp4")])
        self.assertIn("0.25MB 안으로", out.getvalue())
        self.assertIn("c.mp4", out.getvalue())


if __name__ == "__main__":
    unittest.main()
