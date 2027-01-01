import argparse
import contextlib
import io
import json
import os
import shutil
import subprocess
import tempfile
import unittest

from PIL import Image

from shorts import cli, lrc

HAVE_FFMPEG = shutil.which("ffmpeg") and shutil.which("ffprobe")
LRC = "[00:01.00]하나\n[00:03.00]둘\n[00:05.00]셋\n[00:07.00]넷\n"


class ProgressPrinterTest(unittest.TestCase):
    def test_throttles_and_estimates_remaining(self):
        now = [0.0]
        buf = io.StringIO()
        p = cli.ProgressPrinter(buf, clock=lambda: now[0])
        now[0] = 1.0
        p(25, 100)  # 1초에 25% → 남은 75%는 약 3초
        now[0] = 1.1
        p(30, 100)  # 0.3초 안 지나서 건너뜀
        now[0] = 4.0
        p(100, 100)  # 마지막은 항상
        lines = [x for x in buf.getvalue().split("\r") if x]
        self.assertEqual(len(lines), 2)
        self.assertIn(" 25%", lines[0])
        self.assertIn("약 3초", lines[0])
        self.assertIn("100%", lines[1])


class ParseTimeTest(unittest.TestCase):
    def test_formats(self):
        self.assertEqual(cli.parse_time("45"), 45)
        self.assertEqual(cli.parse_time("0:45"), 45)
        self.assertEqual(cli.parse_time("1:02.5"), 62.5)
        self.assertEqual(cli.parse_time(" 2:00 "), 120)

    def test_rejects_bad_input(self):
        for bad in ["", "abc", "1:2:3", "1:75", "-3"]:
            with self.assertRaises(argparse.ArgumentTypeError, msg=bad):
                cli.parse_time(bad)


class SegmentsTest(unittest.TestCase):
    def test_parse_times(self):
        self.assertEqual(cli.parse_times("0:45, 1:30,"), [45, 90])
        self.assertEqual(cli.parse_times("7"), [7])
        for bad in ["", ",", "0:45,abc"]:
            with self.assertRaises(argparse.ArgumentTypeError, msg=bad):
                cli.parse_times(bad)

    def test_segment_paths(self):
        self.assertEqual(cli.segment_paths("a/song.mp4", 1), ["a/song.mp4"])
        self.assertEqual(cli.segment_paths("a/song.preview.mp4", 2),
                         ["a/song.preview-1.mp4", "a/song.preview-2.mp4"])


class CliTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.dir)
        self.lrc = os.path.join(self.dir, "song.lrc")
        with open(self.lrc, "w", encoding="utf-8") as f:
            f.write(LRC)

    def run_cli(self, *argv):
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            cli.main(list(argv))
        return buf.getvalue()

    def test_frame_preview_default_name_and_background(self):
        bg = os.path.join(self.dir, "bg.png")
        Image.new("RGB", (50, 50), (10, 120, 200)).save(bg)
        out = self.run_cli("frame", self.lrc, "--at", "0:00.5", "--bg", bg)
        png = os.path.join(self.dir, "song.png")
        self.assertIn(png, out)
        img = Image.open(png)
        self.assertEqual(img.size, (1080, 1920))
        self.assertEqual(img.getpixel((5, 5)), (10, 120, 200))

    def test_style_option_and_list(self):
        out = self.run_cli("frame", self.lrc, "--at", "0:00.5", "--style", "minimal", "-o",
                           os.path.join(self.dir, "m.png"))
        img = Image.open(out.strip())
        self.assertEqual(img.getpixel((5, 5)), (250, 250, 247))
        self.assertIn("neon", self.run_cli("styles"))
        with self.assertRaises(SystemExit) as cm:
            self.run_cli("frame", self.lrc, "--style", "nope")
        self.assertIn("스타일을 찾을 수 없습니다", str(cm.exception))

    def test_auto_style_picks_by_background(self):
        from unittest import mock
        from shorts.contrast import low_contrast_lines
        from shorts.styles import style_from_dict
        white = Image.new("RGB", (200, 360), (250, 250, 250))
        dark = Image.new("RGB", (200, 360), (20, 20, 30))
        self.assertEqual(cli.auto_style(None), "modern")
        self.assertEqual(cli.auto_style(dark), "modern")
        self.assertEqual(cli.auto_style(white), "modern")  # modern은 가사 뒤 그늘 덕에 흰 사진도 통과
        with mock.patch.object(cli, "AUTO_BASE", "default"):  # 그늘 없는 흰 글자 → bg_dim으로
            style = cli.auto_style(white)
            self.assertEqual(style["extends"], "default")
            self.assertGreater(style["bg_dim"], 0.3)
            r = cli.FrameRenderer(style_from_dict(style, self.dir).scaled(0.25), background=white)
            self.assertEqual(low_contrast_lines(r, lrc.parse(cli.SAMPLE_LYRICS, duration=8)), [])
        with mock.patch.object(cli, "AUTO_BASE", "minimal"):  # 검은 글자 → 어둡게 해도 안 됨
            self.assertEqual(cli.auto_style(dark), "photo")
        path = os.path.join(self.dir, "white.png")
        white.save(path)
        err = io.StringIO()
        with contextlib.redirect_stderr(err):
            self.run_cli("frame", self.lrc, "--at", "0:00.5", "--style", "auto", "--bg", path,
                         "-o", os.path.join(self.dir, "a.png"))
        self.assertIn("--style auto → ", err.getvalue())

    def test_auto_with_overrides(self):
        from unittest import mock
        white = Image.new("RGB", (200, 360), (250, 250, 250))
        self.assertEqual(cli.resolve_auto({"extends": "auto", "font_size": 90}, None),
                         {"extends": "modern", "font_size": 90})
        with mock.patch.object(cli, "AUTO_BASE", "default"):
            got = cli.resolve_auto({"extends": "auto", "font_size": 90}, white)
            self.assertEqual((got["extends"], got["font_size"]), ("default", 90))
            self.assertIn("bg_dim", got)
            got = cli.resolve_auto({"extends": "auto", "bg_dim": 0.9}, white)
            self.assertEqual(got["bg_dim"], 0.9)  # 직접 적은 값이 이김
        # 설정 파일에 {"extends": "auto", ...}로 적어도 렌더됨
        proj = os.path.join(self.dir, "auto.json")
        with open(proj, "w") as f:
            json.dump({"lyrics": self.lrc, "style": {"extends": "auto", "font_size": 50}}, f)
        err = io.StringIO()
        with contextlib.redirect_stderr(err):
            self.run_cli("frame", proj, "--at", "0:00.5", "-o", os.path.join(self.dir, "b.png"))
        self.assertIn('"extends": "modern", "font_size": 50', err.getvalue())

    def test_styles_with_background_photo(self):
        light = os.path.join(self.dir, "light.png")
        Image.new("RGB", (200, 360), (240, 238, 230)).save(light)
        dark = os.path.join(self.dir, "dark.png")
        Image.new("RGB", (200, 360), (20, 20, 30)).save(dark)
        rows = lambda out: {l.split()[0]: l for l in out.splitlines() if l and not l.startswith("배경")}
        out = self.run_cli("styles", "--bg", light)
        self.assertIn("✓", rows(out)["minimal"])
        self.assertIn("✗", rows(out)["default"])
        self.assertIn("테두리", rows(out)["photo"])  # 테두리 글자는 늘 읽힌다고 봄
        self.assertIn("bg_dim을 올리면", out)
        out = self.run_cli("styles", "--bg", dark)
        self.assertIn("✗", rows(out)["minimal"])
        self.assertIn("✓", rows(out)["default"])
        self.assertIn("minimal: 글자가 어두워서", out)  # 검은 글자는 배경을 어둡게 해도 소용없음
        self.assertNotIn("bg_dim을 올리면", out)
        with self.assertRaises(SystemExit):
            self.run_cli("styles", "--bg", os.path.join(self.dir, "none.png"))

    def test_title_and_artist_options(self):
        from shorts.cli import _apply_info, build_parser
        from shorts import lrc as lrc_mod
        ly = lrc_mod.parse("[ti:원래 제목]\n[ar:원래 가수]\n[00:01.00]a")
        args = build_parser().parse_args(["frame", self.lrc, "--title", "새 제목", "--artist", ""])
        _apply_info(args, ly)
        self.assertEqual((ly.meta["ti"], ly.meta["ar"]), ("새 제목", ""))
        args = build_parser().parse_args(["frame", self.lrc])
        ly2 = lrc_mod.parse("[ti:그대로]\n[00:01.00]a")
        self.assertEqual(_apply_info(args, ly2).meta["ti"], "그대로")

    def test_start_after_song_end_is_an_error(self):
        with self.assertRaises(SystemExit) as cm:
            self.run_cli("render", self.lrc, "--start", "1:00")
        self.assertIn("곡 길이", str(cm.exception))

    @unittest.skipUnless(HAVE_FFMPEG, "ffmpeg 없음")
    def test_render_segment_with_audio(self):
        audio = os.path.join(self.dir, "a.m4a")
        subprocess.run(["ffmpeg", "-loglevel", "error", "-f", "lavfi", "-i",
                        "sine=duration=9", "-c:a", "aac", audio], check=True)
        out = os.path.join(self.dir, "clip.mp4")
        msg = self.run_cli("render", self.lrc, "--audio", audio, "--start", "2.5",
                           "--duration", "3", "--fps", "10", "-o", out)
        self.assertIn("clip.mp4", msg)
        self.assertRegex(msg, r"그린 프레임 [1-9]\d*장")  # 겹침 검사로 미리 그린 것도 센다
        info = json.loads(subprocess.run(
            ["ffprobe", "-v", "error", "-show_entries", "format=duration:stream=codec_type",
             "-of", "json", out], capture_output=True, text=True, check=True).stdout)
        self.assertAlmostEqual(float(info["format"]["duration"]), 3, delta=0.1)
        self.assertEqual(len(info["streams"]), 2)

    @unittest.skipUnless(HAVE_FFMPEG, "ffmpeg 없음")
    def test_audio_fades_out_when_cut_mid_song(self):
        from shorts import audio as audio_mod
        import numpy as np
        src = os.path.join(self.dir, "a.wav")
        subprocess.run(["ffmpeg", "-loglevel", "error", "-f", "lavfi", "-i",
                        "sine=frequency=440:duration=9", src], check=True)

        def tail_ratio(*extra):
            out = os.path.join(self.dir, "f.mp4")
            self.run_cli("render", self.lrc, "--audio", src, "--start", "2", "--duration", "4",
                         "--fps", "5", "--preview", "-o", out, *extra)
            pcm = np.abs(audio_mod.read_pcm(out, 0, 4))
            sr = audio_mod.SAMPLE_RATE
            return float(pcm[int(3.7 * sr):int(3.95 * sr)].mean() / pcm[int(1 * sr):int(2 * sr)].mean())

        self.assertLess(tail_ratio(), 0.4)  # 끝 소리가 줄어든다
        self.assertGreater(tail_ratio("--audio-fade", "0"), 0.8)  # 끄면 그대로
        # 곡 설정 파일의 audio_fade: 0도 그대로 쓰이고, 명령줄 값이 우선
        proj = os.path.join(self.dir, "p.json")
        with open(proj, "w") as f:
            json.dump({"lyrics": "song.lrc", "audio_fade": 0}, f)
        args = cli.resolve_args(cli.build_parser().parse_args(["render", proj]))
        self.assertEqual(args.audio_fade, 0)
        args = cli.resolve_args(cli.build_parser().parse_args(["render", proj, "--audio-fade", "2"]))
        self.assertEqual(args.audio_fade, 2)
        args = cli.resolve_args(cli.build_parser().parse_args(["render", self.lrc]))
        self.assertEqual(args.audio_fade, 1.0)
        with open(proj, "w") as f:
            json.dump({"lyrics": "song.lrc", "max_mb": 2.9}, f)
        self.assertEqual(cli.resolve_args(cli.build_parser().parse_args(["render", proj])).max_mb, 2.9)
        self.assertEqual(cli.resolve_args(cli.build_parser().parse_args(
            ["render", proj, "--max-mb", "1.5"])).max_mb, 1.5)

    @unittest.skipUnless(HAVE_FFMPEG, "ffmpeg 없음")
    def test_max_mb_makes_upload_copy_only_when_needed(self):
        out = os.path.join(self.dir, "m.mp4")
        msg = self.run_cli("render", self.lrc, "--duration", "3", "--fps", "10", "--preview",
                           "-o", out, "--max-mb", "5")
        self.assertIn("그대로 올릴 수 있어요", msg)
        self.assertFalse(os.path.exists(os.path.join(self.dir, "m.small.mp4")))
        limit = os.path.getsize(out) * 0.6 / 1e6  # 원본보다 작은 한도 → 올리기용을 만든다
        msg = self.run_cli("render", self.lrc, "--duration", "3", "--fps", "10", "--preview",
                           "-o", out, "--max-mb", f"{limit:.4f}")
        made = [l.split()[2] for l in msg.splitlines() if "올리기용" in l]
        self.assertTrue(made)  # 아주 작은 한도라 조각이 될 수도 있다
        for path in made:
            self.assertTrue(os.path.basename(path).startswith("m.small"))
            self.assertLessEqual(os.path.getsize(path), limit * 1e6)
        self.assertTrue(os.path.exists(out))  # 원본은 남긴다

    @unittest.skipUnless(HAVE_FFMPEG, "ffmpeg 없음")
    def test_preview_is_half_size_and_15fps(self):
        msg = self.run_cli("render", self.lrc, "--duration", "2", "--preview")
        out = os.path.join(self.dir, "song.preview.mp4")
        self.assertIn(out, msg)
        info = json.loads(subprocess.run(
            ["ffprobe", "-v", "error", "-select_streams", "v", "-show_entries",
             "stream=width,height,r_frame_rate", "-of", "json", out],
            capture_output=True, text=True, check=True).stdout)["streams"][0]
        self.assertEqual((info["width"], info["height"], info["r_frame_rate"]), (540, 960, "15/1"))

    @unittest.skipUnless(HAVE_FFMPEG, "ffmpeg 없음")
    def test_multiple_segments(self):
        msg = self.run_cli("render", self.lrc, "--start", "1,4.5", "--duration", "2,1.5",
                           "--fps", "5", "-o", os.path.join(self.dir, "s.mp4"))
        for name, dur in [("s-1.mp4", 2), ("s-2.mp4", 1.5)]:
            path = os.path.join(self.dir, name)
            self.assertIn(path, msg)
            got = float(subprocess.run(
                ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of",
                 "default=nw=1:nk=1", path], capture_output=True, text=True, check=True).stdout)
            self.assertAlmostEqual(got, dur, delta=0.25)

    def test_thumb_time_picks_longest_line(self):
        clip = lrc.parse("[00:00.00]짧은\n[00:01.00]아주 오래 보이는 줄\n[00:05.00]끝\n[00:06.00]\n")
        self.assertAlmostEqual(cli.thumb_time(clip, 6.0), 1.0 + 0.8 * 4.0)
        self.assertEqual(cli.thumb_time(lrc.parse("[00:00.00]\n[00:03.00]\n"), 4.0), 2.0)  # 가사 없음
        tail = lrc.parse("[00:00.00]a\n[00:01.00]길게 보이는 마지막 줄\n", duration=10)
        self.assertLess(cli.thumb_time(tail, 3.0), 3.0)  # 구간 밖으로 나가지 않음

    @unittest.skipUnless(HAVE_FFMPEG, "ffmpeg 없음")
    def test_render_thumb_next_to_each_video(self):
        msg = self.run_cli("render", self.lrc, "--start", "1,4.5", "--duration", "2,1.5", "--fps", "5",
                           "--preview", "--thumb", "-o", os.path.join(self.dir, "t.mp4"))
        for name in ("t-1.jpg", "t-2.jpg"):
            path = os.path.join(self.dir, name)
            self.assertIn(path, msg)
            with Image.open(path) as img:
                self.assertEqual(img.size, (540, 960))  # 미리보기 크기 그대로
        self.assertIn("대표 장면 0:0", msg)
        self.run_cli("render", self.lrc, "--duration", "1", "--fps", "5", "--preview")
        self.assertFalse(os.path.exists(os.path.join(self.dir, "song.preview.jpg")))  # 기본은 안 만듦
        proj = os.path.join(self.dir, "p.json")
        with open(proj, "w") as f:
            json.dump({"lyrics": "song.lrc", "thumb": True, "preview": True, "duration": "1", "fps": 5}, f)
        self.run_cli("render", proj)
        self.assertTrue(os.path.exists(os.path.join(self.dir, "p.preview.jpg")))

    def test_segment_errors_before_rendering(self):
        with self.assertRaises(SystemExit) as cm:
            self.run_cli("render", self.lrc, "--start", "1,2,3", "--duration", "2,2")
        self.assertIn("--start 개수(3)", str(cm.exception))
        with self.assertRaises(SystemExit) as cm:
            self.run_cli("render", self.lrc, "--start", "1,99", "-o", os.path.join(self.dir, "e.mp4"))
        self.assertIn("곡 길이", str(cm.exception))
        self.assertFalse(os.path.exists(os.path.join(self.dir, "e-1.mp4")))  # 하나도 안 만듦

    @unittest.skipUnless(HAVE_FFMPEG, "ffmpeg 없음")
    def test_duration_is_capped_at_song_end(self):
        # 음원 없이: 마지막 줄 끝(7초 + 최대 8초 = 15초)까지만
        msg = self.run_cli("render", self.lrc, "--start", "10", "--duration", "30", "--fps", "5")
        self.assertIn("(5.0s", msg)


if __name__ == "__main__":
    unittest.main()
