"""python -m shorts check: 렌더 없이 문제만 점검(로드맵 41)."""
import contextlib
import io
import json
import os
import shutil
import tempfile
import unittest

from shorts import cli, lrc

LONG = "one two three four five six seven eight nine ten eleven twelve thirteen fourteen"


class CheckTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.dir)

    def run_check(self, lrc_text, *extra, style=None):
        path = os.path.join(self.dir, "song.lrc")
        with open(path, "w", encoding="utf-8") as f:
            f.write(lrc_text)
        argv = ["check", path, *extra]
        if style is not None:
            sp = os.path.join(self.dir, "s.json")
            with open(sp, "w") as f:
                json.dump(style, f)
            argv += ["--style", sp]
        out, err = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            cli.main(argv)
        return out.getvalue(), err.getvalue()

    def test_clean_song(self):
        out, err = self.run_check("[00:01.00]하나\n[00:04.00]둘\n[00:08.00]셋\n")
        self.assertIn("문제 없음", out)
        self.assertEqual(err, "")

    def test_fast_line(self):
        out, err = self.run_check(f"[00:01.00]{LONG}\n[00:02.00]next\n[00:06.00]end\n")
        self.assertIn("1.0초 동안", err)
        self.assertIn("0:01.0", err)
        self.assertIn("주의 1개", out)

    def test_overflow_with_style_and_segments(self):
        style = {"max_rows": 1, "min_font_scale": 0.9}
        text = f"[00:01.00]{LONG}\n[00:10.00]ok\n[00:17.00]{LONG}\n[00:30.00]end\n"
        out, err = self.run_check(text, "--start", "0:00,0:15", "--duration", "10", style=style)
        self.assertEqual(err.count("줄여도"), 2)
        self.assertIn("0:17.0", err)  # 구간 시작을 더한 곡 시각
        self.assertIn("구간 2개에서 주의 2개", out)

    def test_fast_lines_helper_ignores_spaces_and_empty(self):
        ly = lrc.parse("[00:01.00]a b c d e f g h i j k l m\n[00:02.00]\n[00:02.10]x\n[00:05.00]y",
                       duration=8)
        err = io.StringIO()
        with contextlib.redirect_stderr(err):
            n = cli.warn_fast_lines(ly)
        self.assertEqual(n, 1)  # 공백 빼면 13글자/1초 → 경고, 빈 줄·짧은 줄은 무시

    def test_find_gaps(self):
        ly = lrc.parse("[00:04.00]a\n[00:06.00]\n[00:14.00]b\n[00:16.00]c", duration=20)
        self.assertEqual(cli.find_gaps(ly, 20), [(0.0, 4.0), (6.0, 14.0)])
        self.assertEqual(cli.find_gaps(lrc.Lyrics([], {}), 5), [(0.0, 5)])

    def test_late_first_lyric_and_long_break(self):
        text = "[00:04.00]하나\n[00:06.00]\n[00:14.00]둘\n[00:16.00]셋\n[00:30.00]끝\n"
        out, err = self.run_check(text)
        self.assertIn("첫 가사가 4.0초 뒤", err)
        self.assertIn("0:03.0 근처", err)  # 첫 가사 1초 전부터 시작하라고 제안
        self.assertIn("0:06.0~0:14.0 8.0초 동안", err)
        self.assertIn("주의 2개", out)

    def test_gap_offsets_follow_segment_start(self):
        text = "[00:10.00]a\n[00:20.00]b\n[00:22.00]c\n[00:40.00]d\n"
        out, err = self.run_check(text, "--start", "0:05", "--duration", "20")
        self.assertIn("첫 가사가 5.0초 뒤에 나와요(0:05.0부터)", err)
        self.assertIn("0:09.0 근처", err)
        self.assertNotIn("가사가 없어요", err)  # a는 b 직전까지 화면에 남는다

    def test_cut_at_end_suggests_durations(self):
        text = "[00:01.00]하나\n[00:04.00]둘\n[00:09.50]셋\n[00:14.00]넷\n[00:20.00]끝\n"
        out, err = self.run_check(text, "--duration", "10")
        self.assertIn("'셋'(0:09.5)가 0.5초만 보이고 잘려요", err)
        self.assertIn("--duration을 9.5(그 줄 전에 끝) 또는 14.0(그 줄까지)", err)
        out, err = self.run_check(text, "--duration", "9.5")
        self.assertNotIn("잘려요", err)
        out, err = self.run_check(text, "--start", "0:03", "--duration", "12")  # 넷이 1초
        self.assertIn("--duration을 11.0(그 줄 전에 끝) 또는 17.0(그 줄까지)", err)

    def test_whole_song_never_cut(self):
        out, err = self.run_check("[00:01.00]하나\n[00:02.00]둘\n[00:03.00]셋\n")
        self.assertNotIn("잘려요", err)

    def test_check_segment_whole_song_skips_shorts_only_checks(self):
        from shorts.frame import FrameRenderer, Style
        ly = lrc.parse("[00:05.00]하나\n[00:07.00]둘\n[00:20.00]셋", duration=25)
        r = FrameRenderer(Style(progress_bar=False))
        err = io.StringIO()
        with contextlib.redirect_stderr(err):
            self.assertEqual(cli.check_segment(r, ly, 0, 25, whole=True), 0)
            self.assertEqual(cli.check_segment(r, ly, 0, 25), 1)  # 쇼츠로 보면 첫 가사가 늦다
        self.assertEqual(err.getvalue().count("첫 가사"), 1)

    @unittest.skipUnless(shutil.which("ffmpeg"), "ffmpeg 없음")
    def test_render_prints_same_warnings(self):
        path = os.path.join(self.dir, "song.lrc")
        with open(path, "w", encoding="utf-8") as f:
            f.write("[00:01.00]하나\n[00:02.50]둘\n[00:03.80]셋\n[00:06.00]넷\n")
        err = io.StringIO()
        with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(err):
            cli.main(["render", path, "--start", "0:00", "--duration", "4", "--preview",
                      "-o", os.path.join(self.dir, "o.mp4")])
        self.assertIn("'셋'(0:03.8)가 0.2초만 보이고 잘려요", err.getvalue())

    def test_summary_by_kind_and_strict(self):
        text = f"[00:01.00]{LONG}\n[00:02.00]next\n[00:03.00]\n[00:12.00]end\n[00:20.00]x\n"
        out, err = self.run_check(text)
        self.assertIn("(빠른 줄 1, 가사 없는 화면 1)", out)
        with self.assertRaises(SystemExit) as cm:
            self.run_check(text, "--strict")
        self.assertEqual(cm.exception.code, 1)
        out, _ = self.run_check("[00:01.00]하나\n[00:04.00]둘\n[00:08.00]셋\n", "--strict")
        self.assertIn("문제 없음", out)  # 문제 없으면 그냥 끝남

    def test_fix_writes_bg_dim_into_project(self):
        from PIL import Image
        Image.new("RGB", (100, 100), (245, 245, 240)).save(os.path.join(self.dir, "bg.png"))
        with open(os.path.join(self.dir, "song.lrc"), "w", encoding="utf-8") as f:
            f.write("[00:01.00]하나 둘 셋\n[00:04.00]넷 다섯\n[00:08.00]끝\n")
        proj = os.path.join(self.dir, "song.json")

        def check(style, *extra):
            with open(proj, "w", encoding="utf-8") as f:
                json.dump({"lyrics": "song.lrc", "bg": "bg.png", "style": style}, f)
            out = io.StringIO()
            with contextlib.redirect_stdout(out), contextlib.redirect_stderr(io.StringIO()):
                cli.main(["check", proj, *extra])
            with open(proj, encoding="utf-8") as f:
                return out.getvalue(), json.load(f)["style"]

        out, style = check("default", "--fix")
        self.assertIn("고쳤어요", out)
        self.assertEqual(style["extends"], "default")
        self.assertGreater(style["bg_dim"], 0.3)
        out, _ = check(style)  # 고친 설정으로 다시 점검하면 명암비 경고 없음
        self.assertNotIn("명암비", out)
        out, style2 = check({"extends": "warm", "font_size": 60}, "--fix")
        self.assertEqual((style2["extends"], style2["font_size"]), ("warm", 60))  # 다른 값은 그대로
        self.assertIn("bg_dim", style2)
        out, style3 = check("default")  # --fix 없으면 안 바꿈
        self.assertEqual(style3, "default")
        out, style4 = check("default", "--fix", "--style", "warm")
        self.assertEqual(style4, "default")  # 명령줄 스타일로 점검했으면 파일은 그대로
        self.assertIn("설정 파일은 그대로", out)

    def test_checks_module_is_the_single_source(self):
        from shorts import checks
        for name in ("check_segment", "warn_fast_lines", "find_gaps", "fix_contrast", "format_time"):
            self.assertIs(getattr(cli, name), getattr(checks, name))  # cli는 다시 내보내기만


if __name__ == "__main__":
    unittest.main()
