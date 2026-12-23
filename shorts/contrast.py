"""배경 사진 위 가사가 잘 읽히는지: 글자 색과 글자 바로 뒤 배경의 명암비(WCAG 방식).

사진의 밝은 부분(하늘·흰 옷 등) 위에 흰 글자가 오면 테두리·그림자가 없을 때 읽기 어렵다.
글자 둘레(조금 넓힌 글자 모양) 배경 픽셀마다 명암비를 재고, 가장 나쁜 쪽 10% 지점 값을 쓴다.
"""

from __future__ import annotations

import numpy as np
from PIL import ImageFilter

from .lrc import Lyrics

MIN_RATIO = 3.0  # 테두리·그림자 없이 큰 글자에 필요한 최소 명암비(WCAG 큰 글자 기준)
MIN_RATIO_SHADOW = 2.0  # 그림자가 있으면 조금 낮아도 읽힌다


def luminance(rgb: np.ndarray) -> np.ndarray:
    """sRGB(0~255) → 상대 휘도(0~1). 마지막 축이 RGB."""
    c = np.asarray(rgb, dtype=np.float64)[..., :3] / 255.0
    c = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    return c @ np.array([0.2126, 0.7152, 0.0722])


def ratio(l1, l2):
    """두 휘도의 명암비(1~21)."""
    hi, lo = np.maximum(l1, l2), np.minimum(l1, l2)
    return (hi + 0.05) / (lo + 0.05)


def _bands(renderer, line) -> list[tuple[str, tuple, float, float]]:
    """현재 줄 블록의 글자 띠: [("main" 또는 "sub1"…, 색, 위 y, 아래 y)].
    다음 줄 미리보기(일부러 흐린 색)는 넣지 않는다."""
    s = renderer.style
    rows, subs, _, _, size = renderer._block(line)
    out = [("main", s.text_color, rows[0][3] - 0.7 * size, rows[-1][3] + 0.7 * size)] if rows else []
    h = 0.7 * s.sub_font_size
    n, last = 0, None
    for _, color, y, _ in subs:
        if last is None or color != last[1] or y - last[3] > 2.5 * h:  # 색이 바뀌면 다음 보조 줄
            n += 1
            out.append([f"sub{n}", color, y - h, y + h])
        else:
            out[-1][3] = y + h
        last = out[-1]
    return [tuple(b) for b in out]


def _behind(renderer, lyrics: Lyrics, t: float, band: tuple[float, float] | None = None
            ) -> np.ndarray | None:
    """시각 t 현재 줄 글자 둘레의 배경 픽셀(N, 3). band=(위 y, 아래 y)면 그 띠 안 글자만
    (없으면 본문 띠). 글자가 없으면 None."""
    s = renderer.style
    key = renderer.state_key(lyrics, t)
    if key[0] is None:
        return None
    if band is None:
        main = _bands(renderer, lyrics.lines[key[0]])
        if not main or main[0][0] != "main":
            return None
        band = main[0][2:]
    layer = renderer._layer(lyrics, key, color=s.text_color)
    return _pixels_behind(layer, renderer.background_at(t), band)


def _pixels_behind(layer, background, band: tuple[float, float], x_min: int = 0
                   ) -> np.ndarray | None:
    """layer(RGBA)에서 band 띠(위 y, 아래 y)·x_min 오른쪽 글자 둘레의 background 픽셀(N, 3)."""
    alpha = layer.getchannel("A")
    top = max(0, int(band[0]))
    box = alpha.crop((x_min, top, alpha.width, min(alpha.height, int(band[1]) + 1))).getbbox()
    if box is None:
        return None
    pad = 6  # 글자 둘레까지(넓힌 글자 모양이 잘리지 않게)
    box = (max(x_min, box[0] + x_min - pad), max(0, box[1] + top - pad),
           min(alpha.width, box[2] + x_min + pad), min(alpha.height, box[3] + top + pad))
    around = np.asarray(alpha.crop(box).filter(ImageFilter.MaxFilter(9))) > 8  # 반투명 글자도 잡히게
    bg = np.asarray(background.convert("RGB").crop(box))
    behind = bg[around]
    return behind if len(behind) else None


def _score(text_color, behind: np.ndarray) -> float:
    """글자 색(반투명이면 배경과 섞인 실제 색)과 배경의 명암비, 나쁜 쪽 10%."""
    a = text_color[3] / 255 if len(text_color) > 3 else 1.0
    seen = a * np.array(text_color[:3], dtype=np.float64) + (1 - a) * behind
    r = ratio(luminance(seen), luminance(behind))
    return float(np.percentile(r, 10))


def text_contrast(renderer, lyrics: Lyrics, t: float) -> float | None:
    """시각 t 현재 줄 글자와 그 뒤 배경의 명암비(나쁜 쪽 10%). 글자가 없으면 None."""
    behind = _behind(renderer, lyrics, t)
    return None if behind is None else _score(renderer.style.text_color, behind)


def _need(style) -> float:
    return MIN_RATIO_SHADOW if style.shadow >= 0.4 else MIN_RATIO


def _probe_time(line) -> float:
    return min(line.start + 0.5, (line.start + line.end) / 2)


def suggest_dim(renderer, lyrics: Lyrics, lines: list[int]) -> float | None:
    """lines가 모두 기준을 넘도록 하는 bg_dim 값(0.05 단위). 밝은 글자가 아니거나 0.85로도
    안 되면 None(어둡게 해도 소용없음 → 그림자·테두리를 권함)."""
    s = renderer.style
    if luminance(np.array(s.text_color[:3])) < 0.4:
        return None  # 어두운 글자는 배경을 어둡게 하면 더 안 보인다
    pixels = [b for i in lines if (b := _behind(renderer, lyrics, _probe_time(lyrics.lines[i])))
              is not None]
    if not pixels:
        return None
    for step in range(1, 18):
        extra = step * 0.05
        if all(_score(s.text_color, b * (1 - extra)) >= _need(s) for b in pixels):
            total = 1 - (1 - s.bg_dim) * (1 - extra)  # 이미 있는 bg_dim 위에 더 덮는 것
            return round(min(0.95, total + 0.049) // 0.05 * 0.05, 2)  # 0.05 단위로 올림
    return None


def low_contrast_lines(renderer, lyrics: Lyrics) -> list[tuple[int, float]]:
    """명암비가 모자란 현재 줄 [(줄 번호, 명암비)]. 글자 테두리가 있으면 검사하지 않는다."""
    s = renderer.style
    if s.stroke_width > 0:
        return []
    out = []
    for i, line in enumerate(lyrics.lines):
        if not line.text.strip():
            continue
        c = text_contrast(renderer, lyrics, _probe_time(line))
        if c is not None and c < _need(s):
            out.append((i, c))
    return out


def low_contrast_subs(renderer, lyrics: Lyrics) -> list[tuple[int, int, float]]:
    """명암비가 모자란 보조 줄(발음·뜻) [(줄 번호, 몇째 보조 줄(1부터), 명암비)].
    보조 줄은 일부러 흐린 색을 쓰기도 해서 기준은 그림자와 같은 2.0. 테두리가 있으면 검사 안 함."""
    s = renderer.style
    if s.stroke_width > 0:
        return []
    out = []
    for i, line in enumerate(lyrics.lines):
        if not line.text.strip() or not line.subs:
            continue
        t = _probe_time(line)
        for name, color, y0, y1 in _bands(renderer, line):
            if name == "main":
                continue
            behind = _behind(renderer, lyrics, t, (y0, y1))
            if behind is not None and (c := _score(color, behind)) < MIN_RATIO_SHADOW:
                out.append((i, int(name[3:]), c))
    return out


MIN_RATIO_BAR = 3.0  # 글자가 아닌 그림(진행 바)에 필요한 명암비(WCAG 비텍스트 기준)


def progress_contrast(renderer, t: float = 0.0) -> float | None:
    """진행 바 채움 색과 그 둘레 배경의 명암비(나쁜 쪽 10%). 진행 바가 꺼져 있으면 None."""
    s = renderer.style
    if not s.progress_bar:
        return None
    x0, y0, w, h, _ = renderer._progress_geometry(1.0)
    pad = 12
    box = (max(0, x0), max(0, y0 - pad), min(s.width, x0 + w), min(s.height, y0 + h + pad))
    if box[2] <= box[0] or box[3] <= box[1]:
        return None
    behind = np.asarray(renderer.background_at(t).convert("RGB").crop(box)).reshape(-1, 3)
    return _score(s.progress_color, behind.astype(np.float64))


def low_contrast_info(renderer, lyrics: Lyrics) -> list[tuple[str, float]]:
    """곡 제목·가수 글자의 명암비가 모자라면 [("제목" 또는 "가수", 명암비)]. 큰 글자 기준 3.0
    (그림자가 있으면 2.0), 테두리가 있으면 검사 안 함. 카드 앨범 아트는 글자가 아니라 뺀다."""
    s = renderer.style
    if s.stroke_width > 0 or not s.show_info:
        return []
    layer = renderer._draw_info(lyrics.meta)
    if layer is None:
        return []
    rows = [(name, text, size, color) for name, text, size, color in (
        ("제목", lyrics.meta.get("ti", "").strip(), s.title_size, s.title_color),
        ("가수", lyrics.meta.get("ar", "").strip(), s.artist_size, s.artist_color)) if text]
    heights = [size * s.line_spacing for _, _, size, _ in rows]
    x_min = 0
    if s.info_layout == "card" and renderer._cover_img is not None:
        x_min = round(s.width * s.margin_x + s.card_cover_size * 1.1)  # 앨범 아트 오른쪽부터
    y = s.height * s.info_y - sum(heights) / 2
    out = []
    bg = renderer.background_at(0.0)
    for (name, _, size, color), h in zip(rows, heights):
        # center 배치는 줄바꿈될 수 있지만 보통 한 줄: 그 줄 띠만 본다
        behind = _pixels_behind(layer, bg, (y, y + h), x_min)
        if behind is not None and (c := _score(color, behind)) < _need(s):
            out.append((name, c))
        y += h
    return out
