import contextlib
import io
import os
import shutil
import subprocess
import tempfile
import unittest

import numpy as np

from shorts import cli, lrc
from shorts.highlight import loudness, repeat_counts, suggest

SONG = """[00:05.00]첫 절 하나
[00:09.00]첫 절 둘
[00:13.00]첫 절 셋
[00:20.00]후렴 시작해요
[00:24.00]다 함께 불러요
[00:28.00]후렴 끝이에요
[00:35.00]둘째 절 하나
[00:39.00]둘째 절 둘
[00:46.00]후렴 시작해요
[00:50.00]다 함께 불러요!
[00:54.00]후렴 끝이에요
[01:00.00]
"""
HAVE_FFMPEG = shutil.which("ffmpeg") and shutil.which("ffprobe")


class HighlightTest(unittest.TestCase):
    def setUp(self):
        self.ly = lrc.parse(SONG, duration=70)

    def test_repeat_counts_ignore_punctuation(self):
        self.assertEqual(repeat_counts(self.ly), [1, 1, 1, 2, 2, 2, 1, 1, 2, 2, 2])

    def test_chorus_windows_rank_first_and_dont_overlap(self):
        picks = suggest(self.ly, duration=15, count=3)
        self.assertEqual(sorted(h.start for h in picks[:2]), [19.6, 45.0])
        self.assertTrue(all(h.first_line == "후렴 시작해요" for h in picks[:2]))
        self.assertEqual(picks[0].repeated, 3)
        self.assertEqual(picks[2].repeated, 0)  # 남은 자리는 반복 없는 구간
        spans = sorted((h.start, h.start + h.duration) for h in picks)
        self.assertTrue(all(a[1] <= b[0] for a, b in zip(spans, spans[1:])))

    def test_loudness_breaks_ties(self):
        loud = np.zeros(70)
        loud[18:36] = 1.0  # 첫 후렴이 더 크게
        self.assertEqual(suggest(self.ly, 15, 1, loud, 70)[0].start, 19.6)
        loud = np.zeros(70)
        loud[44:60] = 1.0
        self.assertEqual(suggest(self.ly, 15, 1, loud, 70)[0].start, 45.6)  # 곡이 70초라 끝에 안 걸림

    def test_trim_end_avoids_cut_line(self):
        from shorts.highlight import trim_end
        ly = lrc.parse("[00:01.00]a\n[00:05.00]b\n[00:10.50]c\n[00:15.00]d", duration=20)
        self.assertEqual(trim_end(ly, 0.6, 10.5), 9.9)   # c가 0.6초만 보이고 잘릴 뻔 → c 전에 끝
        self.assertEqual(trim_end(ly, 0.6, 12.0), 12.0)  # c가 2.1초 보이면 그대로
        self.assertEqual(trim_end(ly, 0.6, 9.9), 9.9)    # 줄 시작에서 딱 끝나면 그대로
        self.assertEqual(trim_end(ly, 10, 9.6), 9.6)     # d(끝까지)는 구간 안에서 끝나니 그대로

    def test_suggestions_never_end_on_a_fresh_line(self):
        from shorts.highlight import CUT_MIN
        trimmed = [h for h in suggest(self.ly, 9.0, 3) if h.duration < 9.0]
        self.assertEqual(trimmed[0].duration, 8.4)  # 9초면 다음 줄이 0.6초만 보이고 잘려서 줄임
        for dur in (9.0, 13.0, 14.5, 15.0, 16.0):
            for h in suggest(self.ly, dur, 3):
                end = h.start + h.duration
                self.assertLessEqual(h.duration, dur)
                for ln in self.ly.lines:
                    if ln.text and h.start < ln.start < end < ln.end:
                        self.assertGreaterEqual(end - ln.start, CUT_MIN - 1e-6)

    def test_window_kept_inside_song(self):
        for h in suggest(self.ly, 15, 3, song_end=60):
            self.assertLessEqual(h.start + h.duration, 60 + 1e-6)

    def test_loudness_scale(self):
        sr = 100
        pcm = np.concatenate([np.full(sr * 3, 0.01), np.full(sr * 3, 0.5)]).astype(np.float32)
        lv = loudness(pcm, sr)
        self.assertEqual(len(lv), 6)
        self.assertLess(lv[:3].max(), 0.1)
        self.assertGreater(lv[3:].min(), 0.9)

    def test_empty(self):
        self.assertEqual(suggest(lrc.Lyrics([]), 15), [])


@unittest.skipUnless(HAVE_FFMPEG, "ffmpeg 없음")
class SuggestCliTest(unittest.TestCase):
    def test_prints_picks_and_ready_command(self):
        d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, d)
        path = os.path.join(d, "s.lrc")
        with open(path, "w") as f:
            f.write(SONG)
        audio = os.path.join(d, "s.m4a")
        # 두 번째 후렴(44초~)만 소리가 큰 음원
        subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i",
                        "aevalsrc=if(between(t\\,44\\,60)\\,0.6\\,0.05)*sin(2*PI*220*t):d=62",
                        "-c:a", "aac", audio], check=True)
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            cli.main(["suggest", path, "--audio", audio, "--duration", "15", "--count", "2"])
        text = out.getvalue()
        self.assertIn("1. 0:45.6부터 15초", text)
        self.assertIn("render " + path + " --start 19.6,45.6 --duration 15", text)


if __name__ == "__main__":
    unittest.main()
