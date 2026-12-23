"""배경이 밝아 글자가 안 보이는 줄 찾기(로드맵 51)."""
import contextlib
import io
import unittest

import numpy as np
from PIL import Image

from shorts import cli, lrc
from shorts.contrast import low_contrast_lines, low_contrast_subs, luminance, ratio, suggest_dim, text_contrast
from shorts.frame import FrameRenderer, Style

LY = lrc.parse("[00:01.00]안녕하세요 노래\n[00:04.00]둘째 줄", duration=8)
BASE = dict(width=360, height=640, font_size=40, progress_bar=False, show_info=False, fade=0,
            bg_blur=0, bg_dim=0)


def renderer(bg_color, **kw):
    return FrameRenderer(Style(**{**BASE, **kw}), background=Image.new("RGB", (360, 640), bg_color))


class ContrastTest(unittest.TestCase):
    def test_wcag_values(self):
        self.assertAlmostEqual(float(ratio(luminance(np.array([255, 255, 255])),
                                           luminance(np.array([0, 0, 0])))), 21, places=1)
        self.assertAlmostEqual(float(ratio(luminance(np.array([119, 119, 119])),
                                           luminance(np.array([255, 255, 255])))), 4.48, places=1)

    def test_white_text_on_bright_photo_is_flagged(self):
        found = low_contrast_lines(renderer((245, 245, 240)), LY)
        self.assertEqual([i for i, _ in found], [0, 1])
        self.assertLess(found[0][1], 1.5)

    def test_dark_background_or_stroke_or_dim_is_fine(self):
        self.assertEqual(low_contrast_lines(renderer((20, 20, 30)), LY), [])
        self.assertEqual(low_contrast_lines(renderer((245, 245, 240), stroke_width=3), LY), [])
        self.assertEqual(low_contrast_lines(renderer((245, 245, 240), bg_dim=0.75), LY), [])

    def test_shadow_lowers_the_bar(self):
        mid = (150, 150, 150)  # 흰 글자와 명암비 약 2.9
        self.assertTrue(low_contrast_lines(renderer(mid), LY))
        self.assertEqual(low_contrast_lines(renderer(mid, shadow=0.6), LY), [])

    def test_only_background_behind_text_counts(self):
        # 위 절반만 밝은 사진: 가사(가운데 아래)는 어두운 쪽에 있으니 괜찮다
        bg = Image.new("RGB", (360, 640), (20, 20, 30))
        bg.paste((250, 250, 250), (0, 0, 360, 200))
        r = FrameRenderer(Style(**BASE), background=bg)
        self.assertGreater(text_contrast(r, LY, 1.5), 10)
        self.assertIsNone(text_contrast(r, LY, 0.2))  # 첫 줄 전에는 현재 줄 없음

    def test_check_command_message(self):
        err = io.StringIO()
        with contextlib.redirect_stderr(err):
            n = cli.warn_low_contrast(renderer((245, 245, 240)), LY, offset=30)
        self.assertEqual(n, 2)
        self.assertIn("'안녕하세요 노래'(0:31.0)", err.getvalue())
        self.assertIn("bg_dim", err.getvalue())

    def test_suggested_dim_fixes_it(self):
        for color in ((245, 245, 240), (190, 200, 210), (150, 150, 150)):
            with self.subTest(bg=color):
                r = renderer(color)
                found = low_contrast_lines(r, LY)
                dim = suggest_dim(r, LY, [i for i, _ in found])
                self.assertIsNotNone(dim)
                self.assertEqual(low_contrast_lines(renderer(color, bg_dim=dim), LY), [])
                if dim >= 0.1:  # 필요한 만큼만: 0.05 덜 어둡게 하면 아직 모자라다
                    self.assertTrue(low_contrast_lines(renderer(color, bg_dim=dim - 0.1), LY))

    def test_suggestion_builds_on_existing_dim(self):
        dim = suggest_dim(renderer((245, 245, 240), bg_dim=0.3), LY, [0, 1])
        self.assertGreater(dim, 0.3)
        self.assertEqual(low_contrast_lines(renderer((245, 245, 240), bg_dim=dim), LY), [])

    def test_dark_text_gets_no_dim_suggestion(self):
        r = renderer((30, 30, 40), text_color=(20, 20, 20))
        self.assertTrue(low_contrast_lines(r, LY))
        self.assertIsNone(suggest_dim(r, LY, [0, 1]))
        err = io.StringIO()
        with contextlib.redirect_stderr(err):
            cli.warn_low_contrast(r, LY)
        self.assertIn("stroke_width", err.getvalue())
        self.assertNotIn('"bg_dim"', err.getvalue())

    def test_next_line_preview_is_ignored(self):
        # 다음 줄은 일부러 흐리다(배경과 같은 색). 그래도 본문만 재니 경고 없음
        r = renderer((20, 20, 30), next_color=(25, 25, 35))
        self.assertEqual(low_contrast_lines(r, LY), [])

    def test_faint_sub_lines_are_flagged_separately(self):
        ly = lrc.parse("[00:01.00]본문 가사\n[00:01.00]발음 줄\n[00:01.00]뜻 줄\n[00:05.00]다음", duration=8)
        faint = ((255, 255, 255, 230), (255, 255, 255, 40))  # 둘째 보조 줄은 거의 투명
        r = renderer((150, 150, 160), sub_colors=faint, shadow=0.6)
        self.assertEqual(low_contrast_lines(r, ly), [])  # 본문은 그림자 기준을 넘음
        found = low_contrast_subs(r, ly)
        self.assertEqual([(i, n) for i, n, _ in found], [(0, 2)])
        self.assertLess(found[0][2], 1.3)
        err = io.StringIO()
        with contextlib.redirect_stderr(err):
            self.assertEqual(cli.warn_low_contrast(r, ly), 1)
        self.assertIn("2번째 보조 줄", err.getvalue())
        self.assertEqual(low_contrast_subs(renderer((150, 150, 160), sub_colors=faint,
                                                    stroke_width=2), ly), [])

    def test_presets_on_their_own_background_are_readable(self):
        from shorts.styles import list_presets, load_style
        ly = lrc.parse("[00:01.00]본문 가사\n[00:01.00]발음 줄\n[00:01.00]뜻 줄\n[00:05.00]다음", duration=8)
        for name in list_presets():
            with self.subTest(preset=name):
                r = FrameRenderer(load_style(name))
                self.assertEqual(low_contrast_lines(r, ly), [])
                self.assertEqual(low_contrast_subs(r, ly), [])

    def test_progress_bar_contrast(self):
        from shorts.contrast import progress_contrast
        self.assertGreater(progress_contrast(renderer((20, 20, 30), progress_bar=True)), 10)
        self.assertLess(progress_contrast(renderer((245, 245, 240), progress_bar=True)), 1.5)
        self.assertIsNone(progress_contrast(renderer((245, 245, 240))))  # 진행 바 꺼짐
        dark_bar = renderer((245, 245, 240), progress_bar=True, progress_color=(30, 30, 30))
        self.assertGreater(progress_contrast(dark_bar), 10)
        err = io.StringIO()
        with contextlib.redirect_stderr(err):
            n = cli.warn_low_contrast(renderer((245, 245, 240), progress_bar=True, stroke_width=3), LY)
        self.assertEqual(n, 1)  # 글자는 테두리 덕에 통과, 진행 바만
        self.assertIn("진행 바가 배경에 묻혀요", err.getvalue())

    def test_presets_bars_on_their_own_background(self):
        from shorts.contrast import MIN_RATIO_BAR, progress_contrast
        from shorts.styles import list_presets, load_style
        for name in list_presets():
            c = progress_contrast(FrameRenderer(load_style(name)))
            self.assertTrue(c is None or c >= MIN_RATIO_BAR, name)

    def test_title_and_artist_contrast(self):
        from shorts.contrast import low_contrast_info
        ly = lrc.parse("[ti:노래 제목]\n[ar:가수 이름]\n[00:01.00]가사", duration=8)
        info = dict(show_info=True, title_size=40, artist_size=30)
        bright = renderer((245, 245, 240), **info, artist_color=(40, 40, 40))
        self.assertEqual([n for n, _ in low_contrast_info(bright, ly)], ["제목"])  # 흰 제목만
        self.assertEqual(low_contrast_info(renderer((20, 20, 30), **info, artist_color=(200, 200, 200)), ly), [])
        self.assertEqual(low_contrast_info(renderer((245, 245, 240), **info, stroke_width=2), ly), [])
        self.assertEqual(low_contrast_info(renderer((245, 245, 240)), ly), [])  # 곡 정보 숨김
        err = io.StringIO()
        with contextlib.redirect_stderr(err):
            cli.warn_low_contrast(bright, ly)
        self.assertIn("곡 제목 글자가 배경에 묻혀요", err.getvalue())

    def test_card_cover_art_is_not_text(self):
        from shorts.contrast import low_contrast_info
        ly = lrc.parse("[ti:노래 제목]\n[ar:가수]\n[00:01.00]가사", duration=8)
        bg = Image.new("RGB", (360, 640), (20, 20, 30))
        bg.paste((250, 250, 250), (0, 0, 90, 640))  # 앨범 아트 자리(왼쪽) 뒤만 밝다
        cover = Image.new("RGB", (60, 60), (200, 50, 50))
        r = FrameRenderer(Style(**{**BASE, "show_info": True, "info_layout": "card",
                                   "card_cover_size": 60, "artist_color": (200, 200, 200)}),
                          background=bg, cover=cover)
        self.assertEqual(low_contrast_info(r, ly), [])


if __name__ == "__main__":
    unittest.main()
