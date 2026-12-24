"""명령줄 진입점.

    python -m shorts render song.lrc --audio song.mp3 --bg bg.jpg --start 0:45 --duration 30
    python -m shorts frame song.lrc --at 0:50 -o preview.png
"""

from __future__ import annotations

import argparse
import dataclasses
import json
import os
import subprocess
import sys
import time

from PIL import Image

from . import audio, bgvideo, guide, lrc, subtitles
from .frame import FrameRenderer, Style
from .highlight import CUT_MIN  # 구간 끝에서 새 줄이 이보다 짧게 보였다 잘리면 알린다
from .project import load_project, parse_time, parse_times
from .styles import PRESET_DIR, list_presets, load_style, style_from_dict
from .video import VideoOptions, render_video

def probe_duration(path: str) -> float:
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration",
         "-of", "default=nw=1:nk=1", path],
        capture_output=True, text=True)
    if out.returncode != 0:
        raise SystemExit(f"음원 길이를 읽지 못했습니다: {path}\n{out.stderr.strip()}")
    return float(out.stdout)


def _apply_info(args, lyrics: lrc.Lyrics) -> lrc.Lyrics:
    """--title/--artist로 LRC의 곡 정보를 덮어쓴다."""
    if args.title is not None:
        lyrics.meta["ti"] = args.title
    if args.artist is not None:
        lyrics.meta["ar"] = args.artist
    return lyrics


def _style(args) -> Style:
    try:
        if isinstance(args.style, dict):  # 곡 설정 파일에 직접 적은 스타일
            style = style_from_dict(args.style, args.project_dir, "곡 설정 파일의 style")
        else:
            style = load_style(args.style)
    except ValueError as e:
        raise SystemExit(str(e)) from None
    if args.font:
        style.font_path = args.font
    if getattr(args, "preview", False):
        style = style.scaled(0.5)
    return style


def _renderer(args) -> FrameRenderer:
    style = _style(args)
    cover = Image.open(args.cover) if args.cover else None
    if bgvideo.is_video(args.bg):  # 배경 영상은 반복 재생
        try:
            return FrameRenderer(style, cover=cover, bg_video=args.bg)
        except ValueError as e:
            raise SystemExit(str(e)) from None
    bg = Image.open(args.bg) if args.bg else None
    return FrameRenderer(style, background=bg, cover=cover)


class ProgressPrinter:
    """'렌더 중 42% · 남은 시간 약 3초'를 한 줄에 덮어쓰며 보여준다(0.3초마다)."""

    def __init__(self, stream, clock=time.perf_counter):
        self.stream, self.clock = stream, clock
        self.start = clock()
        self.last = -1.0

    def __call__(self, done: int, total: int) -> None:
        now = self.clock()
        if done < total and now - self.last < 0.3:
            return
        self.last = now
        elapsed = now - self.start
        eta = elapsed / done * (total - done) if done else 0
        self.stream.write(f"\r렌더 중 {done * 100 // total:3d}% · 남은 시간 약 {eta:.0f}초   ")
        self.stream.flush()

    def done(self) -> None:
        self.stream.write("\r" + " " * 40 + "\r")
        self.stream.flush()


def segment_paths(base: str, n: int) -> list[str]:
    """구간이 여러 개면 base 이름 뒤에 -1, -2 ...를 붙인다."""
    if n == 1:
        return [base]
    root, ext = os.path.splitext(base)
    return [f"{root}-{k}{ext}" for k in range(1, n + 1)]


def _load_segments(args) -> tuple[lrc.Lyrics, list[tuple[float, float]]]:
    """가사를 읽고 --start/--duration 구간 [(시작, 길이), ...]을 검사해 돌려준다."""
    song_len = probe_duration(args.audio) if args.audio else None
    lyrics = _apply_info(args, lrc.load(args.lrc, duration=song_len))
    if not lyrics.lines:
        raise SystemExit(f"가사 줄이 없습니다: {args.lrc}")

    end_of_song = song_len if song_len is not None else lyrics.lines[-1].end
    starts = args.start
    durations = args.duration or [None]
    if len(durations) == 1:
        durations = durations * len(starts)
    elif len(durations) != len(starts):
        raise SystemExit(f"--duration은 1개이거나 --start 개수({len(starts)})와 같아야 합니다")
    segments = []
    for start, duration in zip(starts, durations):  # 렌더 전에 모든 구간을 먼저 확인
        if start >= end_of_song:
            raise SystemExit(f"--start({start:g}s)가 곡 길이({end_of_song:g}s)를 넘습니다")
        segments.append((start, min(duration or end_of_song - start, end_of_song - start)))
    return lyrics, segments


def cmd_render(args) -> None:
    lyrics, segments = _load_segments(args)
    if args.preview:
        opts = VideoOptions(fps=min(args.fps, 15), preset="ultrafast", crf=28)
    else:
        opts = VideoOptions(fps=args.fps)
    paths = segment_paths(args.out or args.stem + ".mp4", len(segments))
    if args.preview and not args.out:  # 노래-1.preview.mp4 (최종본 노래-1.mp4 옆에 나란히)
        paths = [os.path.splitext(p)[0] + ".preview.mp4" for p in paths]
    with _renderer(args) as renderer:
        _render_segments(args, lyrics, segments, paths, opts, renderer)


def _render_segments(args, lyrics, segments, paths, opts, renderer) -> None:
    if renderer.style.visualizer and not args.audio:
        print("주의: 스타일에 visualizer가 켜져 있지만 --audio가 없어서 음악 막대를 그리지 않아요",
              file=sys.stderr)
    for (start, duration), out in zip(segments, paths):
        clip = lyrics.clip(start, start + duration)
        drawn_before = renderer.layers_drawn  # 아래 점검도 가사를 미리 그려 캐시한다
        # check 명령과 같은 점검. 곡 전체를 렌더할 때는 쇼츠용 점검(늦은 첫 가사·간주)은 뺀다
        whole = start == 0 and duration >= lyrics.lines[-1].end - 1e-6
        check_segment(renderer, lyrics, start, duration, whole=whole)
        t0 = time.perf_counter()
        progress = ProgressPrinter(sys.stderr) if sys.stderr.isatty() else None
        levels = None
        if renderer.style.visualizer and args.audio:
            levels = audio.load_levels(args.audio, start, duration, opts.fps,
                                       renderer.style.viz_bands)
        # 곡 중간에서 자른 쪽만 음원을 부드럽게: 시작이 0초면 페이드 인 없음, 곡 끝까지면 페이드 아웃 없음
        fade = getattr(args, "audio_fade", None)
        fade = 1.0 if fade is None else max(0.0, fade)
        opts = dataclasses.replace(
            opts, fade_in=min(fade, 0.3) if start > 0 else 0.0,
            fade_out=fade if start + duration < lyrics.lines[-1].end - 0.05 else 0.0)
        render_video(clip, out, duration, renderer, opts, audio=args.audio,
                     audio_start=start, on_progress=progress, levels=levels)
        drawn = renderer.layers_drawn - drawn_before
        if progress:
            progress.done()
        print(f"{out}  ({duration:.1f}s, 그린 프레임 {drawn}장, {time.perf_counter() - t0:.1f}s 소요)")
        max_mb = getattr(args, "max_mb", None)
        if max_mb:
            shrink_for_upload(out, max_mb)


def shrink_for_upload(path: str, max_mb: float) -> list[str]:
    """path가 max_mb보다 크면 fit으로 *.small.mp4(또는 조각)를 만든다. 원본은 그대로 둔다."""
    from .fit import fit

    size = os.path.getsize(path)
    if size <= max_mb * 1_000_000:
        print(f"  → {size / 1e6:.2f}MB, {max_mb:g}MB 안이라 그대로 올릴 수 있어요")
        return [path]
    paths = fit(path, int(max_mb * 1_000_000))
    for p in paths:
        print(f"  → 올리기용 {p}  ({os.path.getsize(p) / 1e6:.2f}MB)")
    return paths


def warn_overlaps(renderer, lyrics, times, offset: float = 0.0) -> int:
    """쇼츠 앱 UI에 가려질 내용이 있으면 stderr에 알린다. 알린 개수를 돌려준다."""
    found = guide.find_overlaps(renderer, lyrics, times)
    for content, zone, t in found:
        print(f"주의: {content}이(가) 쇼츠 앱의 '{zone}' 자리에 걸려요 "
              f"({format_time(t + offset)}) — frame --guide로 확인", file=sys.stderr)
    return len(found)


def warn_long_lines(renderer, lyrics, offset: float = 0.0) -> int:
    """max_rows에 맞춰 글자를 줄여도 넘치는 가사가 있으면 stderr에 알린다. 알린 개수를 돌려준다."""
    s = renderer.style
    found = renderer.too_long_lines(lyrics)
    for i, n in found:
        line = lyrics.lines[i]
        preview = _preview(line.text)
        print(f"주의: '{preview}'({format_time(line.start + offset)})은(는) 글자를 "
              f"{s.min_font_scale:.0%}까지 줄여도 {n}줄이에요(max_rows {s.max_rows}) — "
              f"LRC에서 두 줄로 나누거나 min_font_scale을 낮추세요", file=sys.stderr)
    return len(found)


FAST_CPS = 12  # 초당 이보다 많은 글자를 읽어야 하면 너무 빨리 지나가는 줄


def warn_fast_lines(lyrics, offset: float = 0.0) -> int:
    """화면에 머무는 시간에 비해 글자가 많아 읽기 힘든 줄을 stderr에 알린다."""
    n = 0
    for line in lyrics.lines:
        chars = len(line.text.replace(" ", ""))
        shown = line.end - line.start
        if chars and shown > 0 and chars / shown > FAST_CPS:
            preview = _preview(line.text)
            print(f"주의: '{preview}'({format_time(line.start + offset)})은(는) {shown:.1f}초 동안 "
                  f"{chars}글자라 읽기 전에 넘어가요 — LRC 시각을 확인하세요", file=sys.stderr)
            n += 1
    return n


FIRST_LYRIC_MAX = 3.0  # 쇼츠는 첫 몇 초에 넘겨지기 쉬워서 첫 가사가 이보다 늦으면 알린다
GAP_MAX = 6.0  # 구간 중간에 가사 없는 화면이 이보다 길면 알린다


def find_gaps(lyrics, duration: float) -> list[tuple[float, float]]:
    """가사(빈 줄 제외)가 안 보이는 시간대 [(시작, 끝)]. 시각은 구간 기준(0초부터)."""
    gaps, t = [], 0.0
    for line in lyrics.lines:
        if not line.text.strip():
            continue
        if line.start > t:
            gaps.append((t, line.start))
        t = max(t, line.end)
    if duration > t:
        gaps.append((t, duration))
    return gaps


def warn_gaps(lyrics, duration: float, offset: float = 0.0) -> int:
    """첫 가사가 늦게 나오거나 중간에 가사 없는 화면이 길면 stderr에 알린다. 끝부분 여운은 넘어간다."""
    n = 0
    for a, b in find_gaps(lyrics, duration):
        if a == 0 and b > FIRST_LYRIC_MAX:
            print(f"주의: 첫 가사가 {b:.1f}초 뒤에 나와요({format_time(offset)}부터) — "
                  f"쇼츠는 처음 몇 초에 넘겨지기 쉬우니 --start를 {format_time(offset + b - 1)} 근처로 "
                  f"당겨 보세요", file=sys.stderr)
            n += 1
        elif 0 < a and b < duration and b - a > GAP_MAX:
            print(f"주의: {format_time(offset + a)}~{format_time(offset + b)} {b - a:.1f}초 동안 "
                  f"가사가 없어요(간주) — 구간을 나누거나 줄이는 걸 고려하세요", file=sys.stderr)
            n += 1
    return n




def warn_cut_end(lyrics, start: float, duration: float) -> int:
    """구간 끝에서 새 가사 줄이 막 나오자마자 잘리면 알리고 맞는 --duration을 제안한다.
    lyrics는 자르기 전 곡 전체(곡 시각)."""
    end = start + duration
    for line in lyrics.lines:
        if not line.text.strip() or line.start <= start:
            continue
        if line.start < end < line.end and end - line.start < CUT_MIN:
            shorter = line.start - start
            longer = line.end - start
            print(f"주의: 끝에서 '{_preview(line.text)}'({format_time(line.start)})가 "
                  f"{end - line.start:.1f}초만 보이고 잘려요 — --duration을 {shorter:.1f}(그 줄 전에 끝) "
                  f"또는 {longer:.1f}(그 줄까지)로 바꿔 보세요", file=sys.stderr)
            return 1
    return 0


def _preview(text: str) -> str:
    return text if len(text) <= 20 else text[:19] + "…"


def warn_low_contrast(renderer, lyrics, offset: float = 0.0) -> int:
    """배경이 밝아 글자가 잘 안 보이는 줄을 stderr에 알린다."""
    from .contrast import low_contrast_lines, low_contrast_subs, suggest_dim

    found = low_contrast_lines(renderer, lyrics)
    for i, c in found:
        line = lyrics.lines[i]
        print(f"주의: '{_preview(line.text)}'({format_time(line.start + offset)}) 뒤 배경이 밝아 글자가 "
              f"잘 안 보일 수 있어요(명암비 {c:.1f})", file=sys.stderr)
    if found:
        dim = suggest_dim(renderer, lyrics, [i for i, _ in found])
        fix = (f"스타일에 \"bg_dim\": {dim:g}을 넣으면 모두 읽혀요(또는 shadow·stroke_width)" if dim
               else "배경을 어둡게 해도 부족해요 — stroke_width(글자 테두리)나 다른 글자 색을 써 보세요")
        print(f"  → {fix}", file=sys.stderr)
    subs = low_contrast_subs(renderer, lyrics)
    for i, n, c in subs:
        line = lyrics.lines[i]
        print(f"주의: '{_preview(line.text)}'({format_time(line.start + offset)})의 {n}번째 보조 줄(발음·뜻)이 "
              f"배경에 묻혀요(명암비 {c:.1f}) — sub_colors를 더 밝게(투명도 ↓) 하거나 bg_dim을 올려 보세요",
              file=sys.stderr)
    from .contrast import MIN_RATIO_BAR, low_contrast_info, progress_contrast

    info = low_contrast_info(renderer, lyrics)
    for name, c in info:
        print(f"주의: 곡 {name} 글자가 배경에 묻혀요(명암비 {c:.1f}) — title_color·artist_color를 바꾸거나 "
              f"shadow·bg_dim을 올려 보세요", file=sys.stderr)

    bar = progress_contrast(renderer)
    weak_bar = bar is not None and bar < MIN_RATIO_BAR
    if weak_bar:
        print(f"주의: 진행 바가 배경에 묻혀요(명암비 {bar:.1f}) — progress_color를 바꾸거나 bg_dim·bg_shade를 "
              f"올려 보세요", file=sys.stderr)
    return len(found) + len(subs) + weak_bar + len(info)


def check_segment(renderer, lyrics, start: float, duration: float, whole: bool = False,
                  counts: dict | None = None) -> int:
    """한 구간의 모든 점검을 돌려 stderr에 알리고 알린 개수를 돌려준다(render·check 공통).
    whole=True(곡 전체 렌더)면 쇼츠용 점검(늦은 첫 가사·긴 간주)은 넘어간다.
    counts를 주면 {종류: 개수}를 더해 준다(요약 출력용)."""
    clip = lyrics.clip(start, start + duration)
    checks = [
        # 줄마다 한 번씩(페이드가 끝난 뒤) 가림 영역에 걸리는지 확인
        ("앱 화면 가림", lambda: warn_overlaps(
            renderer, clip, [0.0] + [ln.start + 0.3 for ln in clip.lines], offset=start)),
        ("넘치는 줄", lambda: warn_long_lines(renderer, clip, offset=start)),
        ("빠른 줄", lambda: warn_fast_lines(clip, offset=start)),
        ("명암비", lambda: warn_low_contrast(renderer, clip, offset=start)),
    ]
    if not whole:
        checks.append(("가사 없는 화면", lambda: warn_gaps(clip, duration, offset=start)))
    checks.append(("끝 잘림", lambda: warn_cut_end(lyrics, start, duration)))
    n = 0
    for name, run in checks:
        k = run()
        n += k
        if counts is not None and k:
            counts[name] = counts.get(name, 0) + k
    return n


def cmd_check(args) -> None:
    """렌더하지 않고 구간마다 문제(가림 영역, 넘치는 줄, 빨리 지나가는 줄, 가사 없는 화면)만 점검한다."""
    lyrics, segments = _load_segments(args)
    total, counts = 0, {}
    with _renderer(args) as renderer:
        for start, duration in segments:
            total += check_segment(renderer, lyrics, start, duration, counts=counts)
        if counts.get("명암비") and args.fix:
            fix_contrast(args, renderer, lyrics, segments)
    where = f"구간 {len(segments)}개" if len(segments) > 1 else "구간"
    if total:
        kinds = ", ".join(f"{name} {k}" for name, k in counts.items())
        print(f"점검 끝: {where}에서 주의 {total}개 ({kinds})")
    else:
        print(f"점검 끝: {where}에 문제 없음")
    if total and args.strict:
        raise SystemExit(1)


def fix_contrast(args, renderer, lyrics, segments) -> float | None:
    """명암비가 모자란 가사가 있으면 모두 읽히는 bg_dim을 곡 설정 파일의 style에 적는다.
    바꾼 값을 돌려준다(못 고치면 None). 다른 문제는 사람이 판단할 일이라 건드리지 않는다."""
    from .contrast import low_contrast_lines, suggest_dim

    dims = []
    for start, duration in segments:
        clip = lyrics.clip(start, start + duration)
        found = [i for i, _ in low_contrast_lines(renderer, clip)]
        if found:
            dims.append(suggest_dim(renderer, clip, found))
    if not dims:
        print("고칠 것 없음: --fix는 가사 명암비(bg_dim)만 고쳐요")
        return None
    if None in dims:
        print("--fix: 배경을 어둡게 해도 부족한 줄이 있어 못 고쳐요 — stroke_width나 글자 색을 바꿔 주세요")
        return None
    dim = max(dims)
    if not args.project:
        print(f"--fix: 곡 설정 파일(.json)로 점검할 때만 고쳐 써요. 스타일에 \"bg_dim\": {dim:g}를 넣어 주세요")
        return None
    with open(args.project, encoding="utf-8") as f:
        data = json.load(f)
    style = data.get("style", "default")
    if args.style != style and not isinstance(style, dict):  # 명령줄 --style이 설정 파일을 덮었음
        print(f"--fix: 명령줄 --style로 점검해서 설정 파일은 그대로 둬요. bg_dim {dim:g}을 쓰세요")
        return None
    data["style"] = {**style, "bg_dim": dim} if isinstance(style, dict) else {"extends": style,
                                                                               "bg_dim": dim}
    with open(args.project, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print(f"고쳤어요: {args.project}의 style에 \"bg_dim\": {dim:g} — 다시 check 해 보세요")
    return dim


def format_time(sec: float) -> str:
    return f"{int(sec // 60)}:{sec % 60:04.1f}"


def cmd_frame(args) -> None:
    lyrics = _apply_info(args, lrc.load(args.lrc))
    out = args.out or args.stem + ".png"
    with _renderer(args) as renderer:
        img = renderer.render(lyrics, args.at, progress=args.at / max(lyrics.lines[-1].end, 1e-6)
                              if lyrics.lines else None)
        if args.guide:
            img = guide.draw_guide(img)
        img.save(out)
        print(out)
        warn_overlaps(renderer, lyrics, [args.at])
        warn_long_lines(renderer, lyrics)


def cmd_export(args) -> None:
    lyrics, segments = _load_segments(args)
    whole = len(segments) == 1 and segments[0][0] == 0 and not args.duration
    base = args.out or args.stem + "." + args.format
    for (start, duration), out in zip(segments, segment_paths(base, len(segments))):
        # 구간을 주면 렌더한 쇼츠와 맞도록 0초부터 시작하게 옮긴다
        part = lyrics if whole else lyrics.clip(start, start + duration)
        if args.format == "srt":
            text = subtitles.to_srt(part)
        else:
            style = _style(args)
            text = subtitles.to_ass(part, style, font_family(style.font_path))
        with open(out, "w", encoding="utf-8") as f:
            f.write(text)
        print(f"{out}  ({len(part.lines)}줄)")


def font_family(path: str | None) -> str:
    """ASS에 적을 글꼴 이름. 파일에서 읽고, 없으면 흔한 한글 글꼴 이름."""
    from .text import find_korean_font
    from PIL import ImageFont

    path = path or find_korean_font()
    if path:
        try:
            return ImageFont.truetype(path, 10).getname()[0]
        except OSError:
            pass
    return "Noto Sans CJK KR"


def cmd_make(args) -> None:
    """음원 + 가사 텍스트 → (자동 싱크) 노래.lrc → 노래.json → 렌더."""
    from . import autosync

    stem = os.path.splitext(args.audio)[0]
    lrc_path, json_path = stem + ".lrc", stem + ".json"
    lyrics = autosync.read_lines(args.lyrics)
    subs = [autosync.read_lines(p) for p in ([args.pron] if args.pron else []) + args.sub]

    if os.path.exists(lrc_path) and not args.resync:
        print(f"{lrc_path} 있음 — 그대로 씀(다시 맞추려면 --resync)")
    else:
        print("음성 인식으로 가사 시각 맞추는 중… (곡 길이에 따라 1~2분)")
        try:
            text, missing = autosync.make_lrc(args.audio, lyrics, subs, args.title, args.artist,
                                              args.language, args.model)
        except (ValueError, ImportError) as e:
            raise SystemExit(str(e)) from None
        with open(lrc_path, "w", encoding="utf-8") as f:
            f.write(text)
        print(f"{lrc_path}  ({len(lyrics)}줄" +
              (f", 인식 못 해 앞뒤로 추정한 줄: {missing}" if missing else "") + ")")

    if args.pron and args.language == "ja":
        try:
            from .pron import check_lines
            report = check_lines(lyrics, subs[0])
        except ImportError:
            report = None  # pykakasi가 없으면 발음 검사는 건너뜀
        if report:
            nums = ", ".join(str(n) for n, *_ in report)
            print(f"발음 확인해 볼 줄: {nums} — python3 tools/pron.py {args.lyrics} --check {args.pron}")

    base = os.path.dirname(os.path.abspath(json_path))
    rel = lambda p: os.path.relpath(os.path.abspath(p), base)  # noqa: E731
    project = {"lyrics": rel(lrc_path), "audio": rel(args.audio)}
    for key in ("bg", "cover"):
        if getattr(args, key):
            project[key] = rel(getattr(args, key))
    for key in ("style", "title", "artist"):
        if getattr(args, key) is not None:
            project[key] = getattr(args, key)
    if args.start:
        project["start"] = args.start
    if args.duration:
        project["duration"] = args.duration
    for key in ("audio_fade", "max_mb"):  # 다음 render에도 그대로 쓰이게 설정 파일에 남긴다
        if getattr(args, key) is not None:
            project[key] = getattr(args, key)
    with open(json_path, "w", encoding="utf-8") as f:
        json.dump(project, f, ensure_ascii=False, indent=2)
    print(f"{json_path}  (다음부터는 python3 -m shorts render {json_path})")

    argv = ["render", json_path] + (["--preview"] if args.preview else []) + \
        (["-o", args.out] if args.out else [])
    main(argv)


def cmd_suggest(args) -> None:
    """쇼츠로 자를 만한 구간(반복 후렴 + 음량)을 추천하고 바로 쓸 명령을 알려준다."""
    from .highlight import loudness, suggest

    song_len = probe_duration(args.audio) if args.audio else None
    lyrics = lrc.load(args.lrc, duration=song_len)
    loud = None
    if args.audio:
        loud = loudness(audio.read_pcm(args.audio, 0, song_len), audio.SAMPLE_RATE)
    picks = suggest(lyrics, args.duration, args.count, loud, song_len)
    if not picks:
        raise SystemExit("가사 줄이 없어 추천할 구간이 없습니다")
    for n, h in enumerate(picks, 1):
        print(f"{n}. {format_time(h.start)}부터 {h.duration:g}초  점수 {h.score:.2f}  "
              f"반복 줄 {h.repeated}개  「{h.first_line}」")
    ordered = sorted(picks, key=lambda h: h.start)
    starts = ",".join(f"{h.start:g}" for h in ordered)
    lengths = sorted({h.duration for h in ordered})
    durations = (f"{lengths[0]:g}" if len(lengths) == 1
                 else ",".join(f"{h.duration:g}" for h in ordered))
    src = args.project or args.lrc
    print(f"\n→ python3 -m shorts render {src} --start {starts} --duration {durations}")


def cmd_fit(args) -> None:
    """영상을 --max-mb 안으로(필요하면 해상도를 낮추거나 조각으로)."""
    from .fit import fit, plan, probe

    try:
        duration, w, h, has_audio = probe(args.video)
    except ValueError as e:
        raise SystemExit(str(e)) from None
    max_bytes = int(args.max_mb * 1_000_000)
    parts, pw, ph, _ = plan(duration, w, h, max_bytes, has_audio)
    how = f"{pw}x{ph}" + (f", {parts}조각" if parts > 1 else "")
    print(f"{args.video}: {duration:.1f}초 {w}x{h} → {args.max_mb:g}MB 안으로({how})")
    for path in fit(args.video, max_bytes, args.out):
        print(f"{path}  ({os.path.getsize(path) / 1e6:.2f}MB)")


def cmd_styles(args) -> None:
    for name in list_presets():
        with open(os.path.join(PRESET_DIR, f"{name}.json"), encoding="utf-8") as f:
            desc = json.load(f).get("description", "")
        print(f"{name:10} {desc}")


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="python -m shorts", description="가사 쇼츠 렌더러")
    sub = p.add_subparsers(dest="command", required=True)

    common = argparse.ArgumentParser(add_help=False)
    common.add_argument("lrc", help="LRC 가사 파일, 또는 곡 설정 파일(.json)")
    common.add_argument("-o", "--out", help="출력 파일 (기본: 가사·설정 파일 이름)")
    common.add_argument("--bg", help="배경 이미지, 또는 반복 재생할 배경 영상(mp4·mov·webm·gif)")
    common.add_argument("--cover", help="앨범 아트 이미지 (모양·크기·위치는 스타일의 cover_*)")
    common.add_argument("--font", help="폰트 파일 (기본: 스타일 설정 또는 한글 폰트 자동 탐색)")
    common.add_argument("--title", help="화면 위쪽 곡 제목 (기본: LRC [ti:], 빈 문자열이면 숨김)")
    common.add_argument("--artist", help="곡 제목 아래 가수 (기본: LRC [ar:], 빈 문자열이면 숨김)")
    common.add_argument("--style",
                        help="스타일 프리셋 이름 또는 JSON 파일 (목록: python -m shorts styles)")

    r = sub.add_parser("render", parents=[common], help="mp4 영상 만들기")
    r.add_argument("--audio", help="음원 파일")
    r.add_argument("--start", type=parse_times,
                   help="시작 지점 (예: 0:45). 쉼표로 여러 개 주면 구간마다 영상 하나씩: 0:45,1:30")
    r.add_argument("--duration", type=parse_times,
                   help="길이 (기본: 곡 끝까지). 하나면 모든 구간 공통, 여러 개면 구간마다: 20,15")
    r.add_argument("--fps", type=int)
    r.add_argument("--max-mb", type=float, metavar="MB",
                   help="렌더 후 이 크기보다 크면 올리기용 *.small.mp4도 만들기(fit과 같음, 예: 2.9)")
    r.add_argument("--audio-fade", type=float, metavar="초",
                   help="곡 중간에서 자를 때 끝 소리를 줄이는 시간(기본 1초, 0이면 끔). 시작은 0.3초 이하로 짧게")
    r.add_argument("--preview", action="store_true",
                   help="빠른 미리보기: 절반 해상도·15fps, 기본 출력 이름 *.preview.mp4")
    r.set_defaults(func=cmd_render)

    f = sub.add_parser("frame", parents=[common], help="한 장면 PNG 미리보기")
    f.add_argument("--at", type=parse_time, default=0.0, help="미리볼 시각 (예: 0:50)")
    f.add_argument("--guide", action="store_true",
                   help="쇼츠 앱 UI(메뉴·버튼·제목)가 덮는 자리를 반투명 빨강으로 표시")
    f.set_defaults(func=cmd_frame)

    e = sub.add_parser("export", parents=[common], help="SRT/ASS 자막 파일로 내보내기")
    e.add_argument("--format", choices=["srt", "ass"], default="srt",
                   help="srt(어디서나 읽힘) 또는 ass(글꼴·색·위치·노래방 효과 포함)")
    e.add_argument("--audio", help="음원 파일(마지막 줄 끝 시각을 곡 길이에 맞춤)")
    e.add_argument("--start", type=parse_times, help="구간 시작(렌더한 쇼츠와 시각을 맞출 때)")
    e.add_argument("--duration", type=parse_times, help="구간 길이")
    e.set_defaults(func=cmd_export)

    c = sub.add_parser("check", parents=[common],
                       help="렌더 없이 점검: 앱 UI에 가리는 가사, 줄여도 넘치는 줄, 너무 빨리 지나가는 줄, 긴 간주")
    c.add_argument("--audio", help="음원 파일(곡 길이 확인용)")
    c.add_argument("--start", type=parse_times, help="구간 시작(쉼표로 여러 개)")
    c.add_argument("--duration", type=parse_times, help="구간 길이")
    c.add_argument("--fix", action="store_true",
                   help="가사 명암비가 모자라면 알맞은 bg_dim을 곡 설정 파일(.json)의 style에 적기")
    c.add_argument("--strict", action="store_true",
                   help="주의가 하나라도 있으면 종료 코드 1(스크립트에서 렌더 전에 멈추고 싶을 때)")
    c.set_defaults(func=cmd_check)

    m = sub.add_parser("make", help="음원 + 가사 텍스트로 한 번에: 자동 싱크 → 곡 설정 파일 → 렌더")
    m.add_argument("audio", help="음원 파일")
    m.add_argument("lyrics", help="가사 텍스트(한 줄에 한 줄)")
    m.add_argument("--pron", help="발음 파일(가사 바로 아래 보조 줄, 일본어면 오타 의심 줄도 알려줌)")
    m.add_argument("--sub", action="append", default=[], help="그 밖의 보조 줄 파일(뜻 등). 여러 번 가능")
    m.add_argument("--language", default="ja", help="노래 언어 코드(ja, ko, en …)")
    m.add_argument("--model", default="medium", help="음성 인식 모델(small은 빠르고 덜 정확)")
    m.add_argument("--resync", action="store_true", help="노래.lrc가 있어도 다시 맞추기")
    for opt, h in (("--bg", "배경 사진/영상"), ("--cover", "앨범 아트"), ("--style", "스타일"),
                   ("--title", "곡 제목"), ("--artist", "가수"), ("-o", "출력 파일")):
        m.add_argument(opt, dest="out" if opt == "-o" else None, help=h)
    m.add_argument("--start", help="쇼츠 구간 시작(예: 0:45 또는 0:45,1:30)")
    m.add_argument("--duration", help="구간 길이(예: 20)")
    m.add_argument("--preview", action="store_true", help="빠른 미리보기로 렌더")
    m.add_argument("--max-mb", type=float, metavar="MB",
                   help="렌더 후 이 크기보다 크면 올리기용 *.small.mp4도 만들기(예: 2.9)")
    m.add_argument("--audio-fade", type=float, metavar="초",
                   help="곡 중간에서 자를 때 끝 소리를 줄이는 시간(기본 1초, 0이면 끔)")
    m.set_defaults(func=cmd_make)

    g = sub.add_parser("suggest", help="쇼츠로 자를 구간 추천(반복 후렴 + 음량)")
    g.add_argument("lrc", help="LRC 가사 파일, 또는 곡 설정 파일(.json)")
    g.add_argument("--audio", help="음원(주면 소리 큰 구간에 점수를 더 줌)")
    g.add_argument("--duration", type=float, default=30, help="구간 길이(초, 기본 30)")
    g.add_argument("--count", type=int, default=3, help="추천 개수(기본 3)")
    g.set_defaults(func=cmd_suggest)

    t = sub.add_parser("fit", help="영상을 정해진 크기 안으로(업로드 제한용): 다시 인코딩·해상도 낮추기·조각 나누기")
    t.add_argument("video")
    t.add_argument("--max-mb", type=float, default=2.9, help="파일 하나의 최대 크기(MB, 기본 2.9)")
    t.add_argument("-o", "--out", help="출력 파일(조각이면 이름 뒤에 .part1, .part2 …)")
    t.set_defaults(func=cmd_fit)

    sub.add_parser("styles", help="내장 스타일 프리셋 목록").set_defaults(func=cmd_styles)
    return p


_DEFAULTS = {"style": "default", "start": [0.0], "fps": 30, "audio_fade": 1.0}


def resolve_args(args) -> argparse.Namespace:
    """곡 설정 파일(.json)이면 그 값으로 빈 옵션을 채우고, 남은 옵션엔 기본값을 넣는다."""
    args.project_dir = os.getcwd()
    args.project = args.lrc if args.lrc.lower().endswith(".json") else None
    if args.lrc.lower().endswith(".json"):
        try:
            project = load_project(args.lrc)
        except (OSError, ValueError) as e:
            raise SystemExit(f"곡 설정 파일을 읽지 못했습니다: {e}") from None
        args.project_dir, args.stem = project.pop("_base"), project.pop("_stem")
        args.lrc = project.pop("lyrics")
        for key, value in project.items():
            if hasattr(args, key) and (getattr(args, key) is None or getattr(args, key) is False):  # 명령줄 옵션이 우선(0도 값)
                setattr(args, key, value)
    else:
        args.stem = os.path.splitext(args.lrc)[0]
    for key, value in _DEFAULTS.items():
        if getattr(args, key, "-") is None:
            setattr(args, key, value)
    return args


def main(argv: list[str] | None = None) -> None:
    args = build_parser().parse_args(argv)
    if hasattr(args, "lrc"):
        args = resolve_args(args)
    args.func(args)


if __name__ == "__main__":
    main(sys.argv[1:])
