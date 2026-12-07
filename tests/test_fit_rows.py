"""긴 가사 줄을 max_rows에 맞춰 글자를 줄이는 기능(로드맵 37)."""
import unittest

from shorts import lrc
from shorts.frame import FrameRenderer, Style
from shorts.styles import load_style, style_from_dict

LONG = "one two three four five six seven eight nine ten eleven twelve"
BASE = dict(width=400, height=600, font_size=40, next_font_size=30, max_text_width=0.8,
            fade=0, progress_bar=False, show_info=False)


class FitRowsTest(unittest.TestCase):
    def block(self, **kw):
        r = FrameRenderer(Style(**{**BASE, **kw}))
        ly = lrc.parse(f"[00:01.00]{LONG}\n[00:05.00]short", duration=8)
        return r, ly, r._block(ly.lines[0])

    def test_off_by_default_keeps_size(self):
        _, _, (rows, _, _, _, size) = self.block()
        self.assertEqual(size, 40)
        self.assertGreater(len(rows), 2)

    def test_shrinks_until_rows_fit(self):
        _, _, (rows, _, _, _, size) = self.block(max_rows=2, min_font_scale=0.5)
        self.assertLessEqual(len(rows), 2)
        self.assertLess(size, 40)
        self.assertGreaterEqual(size, 20)
        # 한 단계 더 큰 크기로는 안 맞았어야 한다(필요한 만큼만 줄인다)
        _, _, (rows_big, _, _, _, _) = self.block(max_rows=2, min_font_scale=min(1.0, (size + 2) / 40))
        self.assertGreater(len(rows_big), 2)

    def test_stops_at_min_scale(self):
        _, _, (rows, _, _, _, size) = self.block(max_rows=1, min_font_scale=0.8)
        self.assertEqual(size, 32)
        self.assertGreater(len(rows), 1)  # 끝까지 안 맞으면 가장 작은 크기로 그냥 나눈다

    def test_short_line_untouched(self):
        r, ly, _ = self.block(max_rows=2)
        self.assertEqual(r._block(ly.lines[1])[4], 40)

    def test_rendered_text_is_smaller_and_fits(self):
        def ink_rows(**kw):
            r = FrameRenderer(Style(**{**BASE, "show_next": False, **kw}))
            img = r.render(lrc.parse(f"[00:01.00]{LONG}", duration=8), 2)
            box = img.convert("L").point(lambda v: 255 if v > 128 else 0).getbbox()
            return box[3] - box[1]
        self.assertLess(ink_rows(max_rows=2, min_font_scale=0.5), ink_rows())

    def test_karaoke_and_typewriter_use_shrunk_font(self):
        style = Style(**{**BASE, "max_rows": 2, "min_font_scale": 0.5, "reveal": "typewriter"})
        r = FrameRenderer(style)
        words = LONG.split()
        text = "".join(f"<00:0{1 + k // 4}.{(k % 4) * 25:02d}>{w} " for k, w in enumerate(words))
        ly = lrc.parse(f"[00:01.00]{text.strip()}", duration=8)
        for t in (1.2, 2.0, 3.5, 6):
            self.assertEqual(r.render_bytes(ly, t, 0), FrameRenderer(style).render(ly, t, 0).tobytes())

    def test_long_sub_lines_shrink_too(self):
        def subs(**kw):
            r = FrameRenderer(Style(**{**BASE, "sub_font_size": 30, **kw}))
            ly = lrc.parse(f"[00:01.00]short\n[00:01.00]{LONG}\n[00:01.00]tiny", duration=8)
            return r._block(ly.lines[0])[1]
        plain = subs()
        fitted = subs(max_rows=2, min_font_scale=0.5)
        long_rows = [x for x in fitted if x[0] != "tiny"]
        self.assertGreater(len([x for x in plain if x[0] != "tiny"]), 2)
        self.assertLessEqual(len(long_rows), 2)
        self.assertLess(long_rows[0][3].getlength("a"), plain[0][3].getlength("a"))
        tiny = [x for x in fitted if x[0] == "tiny"][0]
        self.assertEqual(tiny[3].getlength("tiny"), plain[-1][3].getlength("tiny"))  # 짧은 보조 줄은 그대로
        # 줄어든 만큼 블록이 덜 내려간다: 보조 줄들이 위아래로 겹치지 않고 차례대로
        ys = [x[2] for x in fitted]
        self.assertEqual(ys, sorted(ys))

    def test_too_long_lines_reports_only_overflow(self):
        ly = lrc.parse(f"[00:01.00]{LONG}\n[00:01.00]{LONG}\n[00:03.00]short\n[00:05.00]{LONG} {LONG}",
                       duration=8)
        self.assertEqual(FrameRenderer(Style(**BASE)).too_long_lines(ly), [])  # 꺼져 있으면 없음
        r = FrameRenderer(Style(**{**BASE, "max_rows": 2, "min_font_scale": 0.5}))
        found = r.too_long_lines(ly)
        self.assertEqual([i for i, _ in found], [2])  # 첫 줄은 줄이면 맞고, 둘째는 짧다
        self.assertGreater(found[0][1], 2)

    def test_render_warns_about_overflow(self):
        import contextlib, io
        from shorts import cli
        r = FrameRenderer(Style(**{**BASE, "max_rows": 1, "min_font_scale": 0.9}))
        ly = lrc.parse(f"[00:01.00]{LONG}\n[00:05.00]ok", duration=8)
        err = io.StringIO()
        with contextlib.redirect_stderr(err):
            cli.warn_long_lines(r, ly, offset=60)
        msg = err.getvalue()
        self.assertIn("1:01.0", msg)
        self.assertIn("90%", msg)
        self.assertIn("one two three", msg)
        self.assertEqual(msg.count("주의"), 1)

    def test_style_validation(self):
        self.assertEqual(style_from_dict({"max_rows": 2, "min_font_scale": 0.6}, ".").max_rows, 2)
        for bad in ({"max_rows": -1}, {"min_font_scale": 0}, {"min_font_scale": 1.5},
                    {"max_rows": 1.5}):
            with self.assertRaises(ValueError):
                style_from_dict(bad, ".")

    def test_modern_preset_caps_rows(self):
        s = load_style("modern")
        self.assertEqual(s.max_rows, 3)


if __name__ == "__main__":
    unittest.main()
