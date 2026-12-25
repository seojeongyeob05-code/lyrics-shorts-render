"""렌더 전 점검: 쇼츠 앱 UI 가림, 넘치는 줄, 빠른 줄, 명암비, 가사 없는 화면, 끝 잘림.

`check` 명령과 `render`가 같이 쓴다. 경고는 모두 stderr에 쓰고 알린 개수를 돌려준다.
"""

from __future__ import annotations

import json
import sys

from . import guide
from .highlight import CUT_MIN  # 구간 끝에서 새 줄이 이보다 짧게 보였다 잘리면 알린다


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
