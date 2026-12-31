import io
import unittest

from shorts import cli, doctor


def fake(tools=("ffmpeg", "ffprobe"), modules=(), fonts=("ko", "ja")):
    return dict(which=lambda t: f"/bin/{t}" if t in tools else None,
                has_module=lambda m: m in modules,
                find_font=lambda lang: f"/fonts/{lang}.ttf" if lang in fonts else None)


class DoctorTest(unittest.TestCase):
    def run_doctor(self, **kw):
        out = io.StringIO()
        code = doctor.run(out, **fake(**kw))
        return code, out.getvalue()

    def test_all_ready(self):
        code, out = self.run_doctor(modules=("faster_whisper", "pykakasi"))
        self.assertEqual(code, 0)
        self.assertIn("모두 준비됐어요", out)
        self.assertNotIn("✗", out)

    def test_optional_missing_is_ok(self):
        code, out = self.run_doctor()
        self.assertEqual(code, 0)
        self.assertIn("– faster-whisper", out)
        self.assertIn("pip install pykakasi", out)
        self.assertIn("영상은 만들 수 있어요", out)

    def test_required_missing_fails(self):
        code, out = self.run_doctor(tools=("ffprobe",), fonts=("ja",))
        self.assertEqual(code, 1)
        self.assertIn("✗ ffmpeg", out)
        self.assertIn("✗ 한글 폰트", out)
        self.assertIn("꼭 필요한 것이 빠졌어요: ffmpeg, 한글 폰트", out)

    def test_columns_line_up_with_korean_names(self):
        _, out = self.run_doctor()
        starts = {doctor._width(line[:line.index("/")]) for line in out.splitlines()
                  if "/bin/" in line or "/fonts/" in line}
        self.assertEqual(len(starts), 1)  # 경로가 모두 같은 칸에서 시작

    def test_cli_command_runs_on_this_machine(self):
        out = io.StringIO()
        import contextlib
        with contextlib.redirect_stdout(out):
            try:
                cli.main(["doctor"])
            except SystemExit as e:
                self.assertEqual(e.code, 1)
        self.assertIn("ffmpeg", out.getvalue())


if __name__ == "__main__":
    unittest.main()
