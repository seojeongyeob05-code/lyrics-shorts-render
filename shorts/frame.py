"""프레임 렌더러: 시각 t의 가사 화면 한 장을 Pillow 이미지로 그린다.

배경 위에 현재 줄(밝게)과 다음 줄(흐리게)을 세로 가운데 근처에 놓는다.
줄이 바뀔 때는 짧게 페이드 아웃→인 하고, 원하면 하단에 진행 바를 그린다.
단어별 타이밍이 있는 줄은 부른 글자만큼 왼쪽부터 밝게 채운다(노래방식).

구조: 가사는 투명 배경(RGBA) 레이어에 그려 캐시하고, 매 프레임 배경 위에 얹는다.
배경이 고정이고 화면이 그대로면 합성 결과도 캐시해서 다시 쓴다.
"""

from __future__ import annotations

import math
from bisect import bisect_right
import dataclasses
from dataclasses import dataclass

from PIL import Image, ImageDraw, ImageFilter

from .lrc import Lyrics
from .text import load_font_chain, wrap

Color = tuple[int, int, int]

# 줌 배경을 새로 계산하는 초당 횟수. 1080x1920 배경 확대 한 번에 ~20ms가 들어
# 매 프레임 하면 느리다. 기본 줌(24초 주기 8%)에서 가장자리가 초당 6px 정도 움직이므로
# 15번이면 한 번에 0.4px — 눈으로 구분되지 않는다.
ZOOM_UPDATES_PER_SEC = 15


@dataclass
class Style:
    width: int = 1080
    height: int = 1920
    bg_color: Color = (16, 16, 24)  # 배경 이미지가 없을 때 배경색(그라데이션이면 위쪽 색)
    bg_gradient: Color | None = None  # 아래쪽 색. 주면 bg_color → bg_gradient 세로 그라데이션
    bg_blur: float = 0  # 배경 이미지 흐림 반경(px). 가사가 잘 읽히게
    bg_dim: float = 0  # 배경을 검게 덮는 정도(0~1)
    bg_shade: float = 0  # 아래쪽(과 위쪽 살짝)을 점점 어둡게 — 글자 자리만 가라앉히는 그라데이션(0~1)
    bg_zoom: float = 0  # 배경을 천천히 확대했다 돌아오는 정도(0.08 = 최대 8%). 0이면 고정
    bg_zoom_period: float = 20  # 확대 → 원래 크기로 돌아오는 한 주기(초)
    bg_pan: float = 0  # 확대될 때 가로로 흘러가는 정도(-1 왼쪽 ~ 1 오른쪽)
    text_color: Color = (255, 255, 255)
    next_color: Color = (150, 150, 165)
    show_next: bool = True  # 현재 줄 아래에 다음 줄을 미리 보여줄지
    unsung_color: Color = (105, 105, 120)  # 노래방식 줄에서 아직 안 부른 글자
    stroke_width: int = 0  # 글자 테두리 두께(px). 사진 배경 위에서 읽기 좋게
    stroke_color: Color = (0, 0, 0)
    font_path: str | None = None  # None이면 한글 폰트 자동 탐색(text.find_korean_font)
    fallback_font_paths: tuple[str, ...] = ()  # 앞 폰트에 없는 글자를 그릴 폰트들(한글·일본어 폰트는 자동으로 덧붙음)
    sub_font_path: str | None = None  # 보조 줄 폰트(예: 원문은 일본어 폰트, 발음·뜻은 한글 폰트). 없으면 font_path
    info_font_path: str | None = None  # 곡 정보 폰트. 없으면 sub_font_path → font_path
    text_align: str = "center"  # center / left(왼쪽 정렬, margin_x부터)
    margin_x: float = 0.08  # left 정렬일 때 왼쪽 여백(화면 폭 대비)
    shadow: float = 0  # 글자 그림자 진하기(0~1). 테두리보다 부드럽게 읽히게
    shadow_blur: int = 10  # 그림자 흐림(px)
    shadow_offset: int = 3  # 그림자를 아래로 내리는 거리(px)
    font_size: int = 72
    next_font_size: int = 52
    sub_font_size: int = 40  # 보조 줄(발음·번역) 글자 크기
    sub_gap: int = 14  # 가사와 보조 줄, 보조 줄끼리 사이 간격(px)
    sub_colors: tuple[Color, ...] = ((205, 205, 220),)  # 보조 줄 색(여러 개면 줄마다 차례로)
    line_gap: int = 48  # 현재 줄과 다음 줄 사이 간격(px)
    line_spacing: float = 1.25  # 한 가사가 여러 줄로 나뉠 때 줄 높이(글자 크기 배수)
    max_rows: int = 0  # 한 가사가 이 줄 수보다 길게 나뉘면 글자를 줄여 맞춘다(0이면 끔)
    min_font_scale: float = 0.7  # max_rows에 맞출 때 글자를 줄이는 한계(원래 크기 대비)
    max_text_width: float = 0.68  # 화면 폭 대비 최대 글줄 폭. 가운데 정렬이라 오른쪽 끝이 0.84 — 쇼츠 오른쪽 버튼 줄(0.85~)에 안 걸리게
    center_y: float = 0.5  # 현재 줄의 세로 위치(0=위, 1=아래)
    fade: float = 0.24  # 화면이 바뀔 때 전환 시간(초). 0이면 끔
    transition: str = "fade"  # fade(사라졌다 나타남) / slide(위로 밀려 올라감)
    reveal: str = "none"  # none / typewriter(현재 줄이 한 글자씩 나타남)
    reveal_cps: float = 14  # typewriter 속도(초당 글자). 줄 길이의 60% 안에는 다 나오게 줄인다
    progress_bar: bool = True  # render(..., progress=)를 받으면 하단 진행 바를 그림
    progress_color: Color = (255, 255, 255)
    progress_track: Color = (70, 70, 84)
    progress_height: int = 8
    progress_width: float = 0.7  # 화면 폭 대비
    progress_bottom: int = 420  # 화면 아래 끝에서 띄울 거리(px). 쇼츠 아래쪽 제목·설명 위로
    visualizer: bool = False  # 음악 반응 막대. render(..., levels=)로 막대 높이를 받는다
    viz_bands: int = 32  # 막대 수(저음 → 고음)
    viz_height: int = 140  # 가장 높은 막대(px)
    viz_width: float = 0.68  # 화면 폭 대비
    viz_bottom: int = 452  # 막대 바닥이 화면 아래 끝에서 떨어진 거리(px). 진행 바 바로 위
    viz_gap: float = 0.35  # 막대 사이 틈(한 칸 대비)
    viz_color: Color = (255, 255, 255)
    show_info: bool = True  # 곡 정보(LRC [ti:] 제목, [ar:] 가수)를 화면 위쪽에 표시
    info_layout: str = "center"  # center(가운데 큰 글씨) / card(왼쪽 위 작은 앨범 아트 + 제목·가수)
    card_cover_size: int = 128  # card일 때 앨범 아트 한 변(px)
    info_y: float = 0.14  # 곡 정보 블록의 세로 가운데(0=위, 1=아래)
    title_size: int = 54
    artist_size: int = 38
    title_color: Color = (255, 255, 255)
    artist_color: Color = (170, 170, 185)
    cover_size: int = 420  # 앨범 아트 한 변(px). FrameRenderer(cover=...)를 줬을 때만 그림
    cover_y: float = 0.31  # 앨범 아트의 세로 가운데
    cover_shape: str = "rounded"  # rounded(둥근 사각) / circle(원) / square
    cover_radius: float = 0.08  # rounded일 때 모서리 반지름(한 변 대비)
    cover_shadow: float = 0.5  # 아래 그림자 진하기(0이면 없음)

    def scaled(self, k: float) -> Style:
        """픽셀 단위 값을 k배 한 Style(빠른 미리보기용 저해상도). 크기는 짝수로 맞춘다."""
        def px(v: int) -> int:
            return max(1, round(v * k)) if v else 0

        def even(v: int) -> int:
            return max(2, round(v * k / 2) * 2)  # H.264(yuv420p)는 가로세로가 짝수여야 한다

        return dataclasses.replace(
            self, width=even(self.width), height=even(self.height),
            font_size=px(self.font_size), next_font_size=px(self.next_font_size),
            line_gap=px(self.line_gap), stroke_width=px(self.stroke_width),
            sub_font_size=px(self.sub_font_size), sub_gap=px(self.sub_gap),
            title_size=px(self.title_size), artist_size=px(self.artist_size),
            cover_size=px(self.cover_size), card_cover_size=px(self.card_cover_size),
            shadow_blur=px(self.shadow_blur), shadow_offset=px(self.shadow_offset),
            progress_height=px(self.progress_height), progress_bottom=px(self.progress_bottom),
            viz_height=px(self.viz_height), viz_bottom=px(self.viz_bottom),
            bg_blur=self.bg_blur * k)


def cover_fit(img: Image.Image, size: tuple[int, int]) -> Image.Image:
    """비율을 유지하며 size를 꽉 채우도록 키운 뒤 가운데를 잘라낸다."""
    w, h = size
    scale = max(w / img.width, h / img.height)
    resized = img.resize(
        (max(w, round(img.width * scale)), max(h, round(img.height * scale))),
        Image.LANCZOS,
    )
    left = (resized.width - w) // 2
    top = (resized.height - h) // 2
    return resized.crop((left, top, left + w, top + h))


def make_background(s: Style, image: Image.Image | None = None) -> Image.Image:
    """Style에 맞춘 배경 한 장: 이미지(꽉 채움) 또는 단색/그라데이션, 그 위에 흐림·어둡게.

    bg_zoom이 있으면 확대해도 흐려지지 않게 (1 + bg_zoom)배 크기로 만든다.
    """
    k = 1 + max(0.0, s.bg_zoom)
    size = (round(s.width * k), round(s.height * k))
    if image is not None:
        bg = cover_fit(image.convert("RGB"), size)
    elif s.bg_gradient is not None:
        # 1px 폭 세로 띠를 만든 뒤 늘린다
        strip = Image.new("RGB", (1, size[1]))
        top, bottom = s.bg_color, s.bg_gradient
        for y in range(size[1]):
            a = y / max(1, size[1] - 1)
            strip.putpixel((0, y), tuple(round(c0 + (c1 - c0) * a) for c0, c1 in zip(top, bottom)))
        bg = strip.resize(size, Image.NEAREST)
    else:
        bg = Image.new("RGB", size, s.bg_color)
    if s.bg_blur > 0:
        bg = bg.filter(ImageFilter.GaussianBlur(s.bg_blur * k))
    if s.bg_dim > 0:
        bg = Image.blend(bg, Image.new("RGB", size, (0, 0, 0)), min(1.0, s.bg_dim))
    if s.bg_shade > 0:
        # 위 20%는 살짝, 35% 아래부터는 점점 진하게 어두워지는 세로 그라데이션
        strip = Image.new("L", (1, size[1]))
        top_amt, h = 0.6 * s.bg_shade, size[1]
        for y in range(h):
            a = y / max(1, h - 1)
            v = top_amt * max(0.0, 1 - a / 0.2) + s.bg_shade * max(0.0, (a - 0.35) / 0.65)
            strip.putpixel((0, y), round(255 * min(1.0, v)))
        bg = Image.composite(Image.new("RGB", size, (0, 0, 0)), bg, strip.resize(size))
    return bg


def darken_mask(s: Style, size: tuple[int, int]) -> Image.Image | None:
    """bg_dim(전체)과 bg_shade(위·아래 그라데이션)를 합친 '검게 덮을 정도' L 마스크. 둘 다 없으면 None.
    배경 영상처럼 매 프레임 바뀌는 배경에 쓴다(사진은 make_background가 직접 입힌다)."""
    if s.bg_dim <= 0 and s.bg_shade <= 0:
        return None
    strip = Image.new("L", (1, size[1]))
    h, dim = size[1], min(1.0, s.bg_dim)
    for y in range(h):
        a = y / max(1, h - 1)
        shade = 0.6 * s.bg_shade * max(0.0, 1 - a / 0.2) + s.bg_shade * max(0.0, (a - 0.35) / 0.65)
        strip.putpixel((0, y), round(255 * (1 - (1 - dim) * (1 - min(1.0, shade)))))
    return strip.resize(size)


def _ellipsize(text: str, font, max_w: float) -> str:
    """max_w(px)를 넘으면 뒤를 잘라 …을 붙인다."""
    if font.getlength(text) <= max_w:
        return text
    while text and font.getlength(text + "…") > max_w:
        text = text[:-1]
    return text.rstrip() + "…"


def _solid_bbox(layer: Image.Image):
    """불투명도 25% 이상인 픽셀만 따진 영역(겹침 검사용)."""
    return layer.getchannel("A").point(lambda v: 255 if v >= 64 else 0).getbbox()


def _bbox(layer: Image.Image):
    """RGBA 레이어에서 글자가 있는 영역. 캐시된 레이어는 바뀌지 않으므로 한 번만 계산한다
    (1080x1920 전체를 훑는 getbbox가 프레임마다 ~2ms)."""
    bbox = getattr(layer, "_shorts_bbox", False)
    if bbox is False:
        bbox = layer.getbbox()
        layer._shorts_bbox = bbox
    return bbox


COVER_SHAPES = ("rounded", "circle", "square")
ALIGNS = ("center", "left")
INFO_LAYOUTS = ("center", "card")
TRANSITIONS = ("fade", "slide")
REVEALS = ("none", "typewriter")
_HIDDEN = (0, 0, 0, 0)  # _layer 색으로 주면 현재 줄을 그리지 않는다(다음 줄 자리는 그대로)


def _shape_mask(shape: str, size: int, radius: float) -> Image.Image:
    """앨범 아트 모양 마스크. 가장자리가 계단지지 않게 4배로 그려 줄인다."""
    big = Image.new("L", (size * 4, size * 4), 0)
    d = ImageDraw.Draw(big)
    if shape == "circle":
        d.ellipse((0, 0, size * 4 - 1, size * 4 - 1), fill=255)
    elif shape == "rounded":
        d.rounded_rectangle((0, 0, size * 4 - 1, size * 4 - 1), radius=round(size * 4 * radius), fill=255)
    else:
        d.rectangle((0, 0, size * 4, size * 4), fill=255)
    return big.resize((size, size), Image.LANCZOS)


def add_shadow(layer: Image.Image, opacity: float, blur: int, offset: int) -> Image.Image:
    """RGBA 레이어 아래에 글자 모양을 흐리게 번진 검은 그림자를 깐 새 레이어."""
    bbox = _bbox(layer)
    if not bbox or opacity <= 0:
        return layer
    pad = blur * 3 + offset
    box = (max(0, bbox[0] - pad), max(0, bbox[1] - pad),
           min(layer.width, bbox[2] + pad), min(layer.height, bbox[3] + pad))
    part = layer.crop(box)
    alpha = part.getchannel("A").filter(ImageFilter.GaussianBlur(blur))
    alpha = alpha.point(lambda v: round(v * min(1.0, opacity)))
    shadow = Image.new("RGBA", part.size, (0, 0, 0, 0))
    shadow.paste((0, 0, 0, 255), (0, offset), alpha.crop((0, 0, part.width, part.height - offset)))
    out = layer.copy()
    out.paste(Image.alpha_composite(shadow, part), box[:2])
    out._shorts_bbox = box
    return out


def make_cover_layer(s: Style, cover: Image.Image) -> Image.Image:
    """앨범 아트를 모양대로 오려 그림자와 함께 cover_y에 놓은 전체 화면 크기 RGBA 레이어."""
    if s.cover_shape not in COVER_SHAPES:
        raise ValueError(f"cover_shape는 {', '.join(COVER_SHAPES)} 중 하나여야 합니다: {s.cover_shape!r}")
    size = s.cover_size
    art = cover_fit(cover.convert("RGB"), (size, size))
    mask = _shape_mask(s.cover_shape, size, s.cover_radius)

    x, y = (s.width - size) // 2, round(s.height * s.cover_y - size / 2)
    layer = Image.new("RGBA", (s.width, s.height), (0, 0, 0, 0))
    if s.cover_shadow > 0:
        shadow = Image.new("L", (s.width, s.height), 0)
        shadow.paste(mask, (x, y + round(size * 0.04)))
        shadow = shadow.filter(ImageFilter.GaussianBlur(size * 0.06))
        layer.putalpha(shadow.point(lambda v: round(v * min(1.0, s.cover_shadow))))
    layer.paste(art, (x, y), mask)
    return layer


class FrameRenderer:
    def __init__(self, style: Style | None = None, background: Image.Image | None = None,
                 cover: Image.Image | None = None, bg_video: str | None = None):
        """bg_video: 배경으로 반복 재생할 영상 파일(주면 background·bg_zoom은 쓰지 않음).
        영상을 쓰면 다 쓴 뒤 close()로 ffmpeg를 정리한다."""
        self.style = s = style or Style()
        self._video = None
        if bg_video:
            from .bgvideo import BackgroundVideo
            size = (s.width, s.height)
            self._video = BackgroundVideo(bg_video, size, s.bg_blur, darken_mask(s, size))
        if s.reveal not in REVEALS:
            raise ValueError(f"reveal은 {', '.join(REVEALS)} 중 하나여야 합니다: {s.reveal!r}")
        if s.transition not in TRANSITIONS:
            raise ValueError(f"transition은 {', '.join(TRANSITIONS)} 중 하나여야 합니다: {s.transition!r}")
        if s.text_align not in ALIGNS:
            raise ValueError(f"text_align은 {', '.join(ALIGNS)} 중 하나여야 합니다: {s.text_align!r}")
        if s.info_layout not in INFO_LAYOUTS:
            raise ValueError(f"info_layout은 {', '.join(INFO_LAYOUTS)} 중 하나여야 합니다: {s.info_layout!r}")
        self._cover_img = cover
        # card 배치에선 앨범 아트를 곡 정보 카드 안에 작게 그리므로 큰 앨범 아트는 없다
        self._cover = (make_cover_layer(s, cover)
                       if cover is not None and s.info_layout == "center" else None)
        self._bg = make_background(s, background)
        # 많이 흐린 배경은 절반 크기에서 확대해도 눈으로 차이가 없다(최대 1/255). 줌 배경을
        # 매번 다시 계산하는 비용이 약 30% 준다.
        self._zoom_src, self._zoom_k = self._bg, 1.0
        if s.bg_zoom > 0 and s.bg_blur >= 8:
            self._zoom_k = 0.5
            self._zoom_src = self._bg.resize(
                (round(self._bg.width / 2), round(self._bg.height / 2)), Image.BILINEAR)
        fb = s.fallback_font_paths
        self._font = load_font_chain(s.font_path, s.font_size, fb)
        self._next_font = load_font_chain(s.font_path, s.next_font_size, fb)
        sub_path = s.sub_font_path or s.font_path
        info_path = s.info_font_path or sub_path
        self._sub_font = load_font_chain(sub_path, s.sub_font_size, fb)
        self._fit_cache: dict = {}  # (글자, 크기, 폰트 경로) → (글줄들, 폰트, 크기)
        self._title_font = load_font_chain(info_path, s.title_size, fb)
        self._artist_font = load_font_chain(info_path, s.artist_size, fb)
        # 앨범 아트 + 곡 정보 레이어(RGBA). 가사와 따로, 페이드 없이 얹는다
        self._overlay: Image.Image | None = self._cover
        self._cache: dict[tuple, Image.Image] = {}  # 가사 레이어(RGBA)
        self._blocks: dict = {}  # 줄 → 배치 결과
        self._cache_owner: Lyrics | None = None
        self._bounds: list[float] = []
        self._static: tuple[Image.Image, Image.Image] | None = None  # (레이어, 배경과 합성)
        self._zoomed: tuple[float, Image.Image] | None = None  # 마지막으로 계산한 줌 배경
        self._bytes_of: Image.Image | None = None  # render_bytes가 바이트로 바꿔 둔 화면
        self._bytes = b""
        self.layers_drawn = 0  # 실제로 새로 그린 가사 레이어 수(성능 확인용)

    def render(self, lyrics: Lyrics, t: float, progress: float | None = None,
               levels=None) -> Image.Image:
        """시각 t의 화면. progress(0~1)를 주면 진행 바, levels(막대 높이 0~1 목록)를 주면
        음악 반응 막대도 그린다."""
        img, shared = self._frame(lyrics, t)
        if shared:
            img = img.copy()  # 캐시된 화면 위에 진행 바를 그리지 않도록
        self._draw_dynamic(img, progress, levels, 0)
        return img

    def render_bytes(self, lyrics: Lyrics, t: float, progress: float | None = None,
                     levels=None) -> bytes:
        """render(...).tobytes()와 같은 결과. 영상 인코딩용 빠른 경로.

        화면이 그대로인 구간(페이드·노래방 진행·배경 줌 없음)은 화면 바이트를 한 번만
        만들어 두고, 매 프레임 바뀌는 진행 바·음악 막대가 있는 줄 띠만 다시 그려 덮어쓴다.
        1080x1920 한 장을 바이트로 바꾸는 데 4~5ms가 들어서 대부분의 프레임에서 이 비용을 없앤다.
        """
        s = self.style
        img, shared = self._frame(lyrics, t)
        if not shared:
            self._draw_dynamic(img, progress, levels, 0)
            return img.tobytes()
        if self._bytes_of is not img:
            self._bytes_of, self._bytes = img, img.tobytes()
        rows = self._dynamic_rows(progress, levels)
        if rows is None:
            return self._bytes
        y0, y1 = rows
        strip = img.crop((0, y0, s.width, y1))
        self._draw_dynamic(strip, progress, levels, y0)
        buf = bytearray(self._bytes)
        buf[y0 * s.width * 3:y1 * s.width * 3] = strip.tobytes()
        return bytes(buf)

    def _draw_dynamic(self, img: Image.Image, progress, levels, dy: int) -> None:
        """매 프레임 바뀌는 것(진행 바, 음악 막대)을 그린다. img가 화면의 dy줄부터 시작하는 띠일 수 있다."""
        if progress is not None and self.style.progress_bar:
            self._draw_progress(img, progress, dy)
        if levels is not None and self.style.visualizer:
            self._draw_viz(img, levels, dy)

    def _dynamic_rows(self, progress, levels) -> tuple[int, int] | None:
        """_draw_dynamic이 건드리는 줄 범위 [y0, y1). 없으면 None."""
        spans = []
        if progress is not None and self.style.progress_bar:
            _, y0, _, h, _ = self._progress_geometry(progress)
            spans.append((y0, y0 + h))
        if levels is not None and self.style.visualizer:
            _, y0, _, h = self._viz_geometry()
            spans.append((y0, y0 + h))
        if not spans:
            return None
        return min(a for a, _ in spans), max(b for _, b in spans)

    def close(self) -> None:
        """배경 영상을 읽는 ffmpeg를 끝낸다(영상이 없으면 할 일 없음)."""
        if self._video is not None:
            self._video.close()

    def __enter__(self):
        return self

    def __exit__(self, *exc) -> None:
        self.close()

    def background_at(self, t: float) -> Image.Image:
        """시각 t의 배경(돌려받은 이미지를 고치지 말 것)."""
        s = self.style
        if self._video is not None:
            return self._video.frame_at(t)
        if s.bg_zoom <= 0:
            return self._bg
        t = round(t * ZOOM_UPDATES_PER_SEC) / ZOOM_UPDATES_PER_SEC
        if self._zoomed is not None and self._zoomed[0] == t:
            return self._zoomed[1]
        # 0 → 1 → 0으로 부드럽게 오가는 위상: 확대했다가 원래 크기로 돌아온다
        phase = 0.5 - 0.5 * math.cos(2 * math.pi * t / s.bg_zoom_period)
        scale = 1 + s.bg_zoom * phase
        bw, bh = self._zoom_src.size
        w, h = bw / scale, bh / scale
        cx = bw / 2 + max(-1.0, min(1.0, s.bg_pan)) * (bw - w) / 2
        cy = bh / 2
        bg = self._zoom_src.resize((s.width, s.height), Image.BILINEAR,
                                   box=(cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2))
        self._zoomed = (t, bg)
        return bg

    def too_long_lines(self, lyrics: Lyrics) -> list[tuple[int, int]]:
        """max_rows가 켜져 있을 때, 글자를 최소(min_font_scale)까지 줄여도 넘치는 현재 줄:
        [(줄 번호, 나뉜 줄 수)]. 보조 줄이 넘쳐도 그 줄의 가장 많은 줄 수로 알린다."""
        s = self.style
        if s.max_rows <= 0:
            return []
        out = []
        for i, line in enumerate(lyrics.lines):
            if not line.text.strip():
                continue
            rows = self._block(line)[0]
            counts = [len(rows)]
            sub_path = s.sub_font_path or s.font_path
            counts += [len(self._fit(sub, self._sub_font, s.sub_font_size, sub_path)[0])
                       for sub in line.subs if sub.strip()]
            if max(counts) > s.max_rows:
                out.append((i, max(counts)))
        return out

    def content_boxes(self, lyrics: Lyrics, t: float) -> list[tuple[str, tuple[int, int, int, int]]]:
        """시각 t에 그려지는 것들의 영역: [(이름, (x0, y0, x1, y1)), ...]."""
        boxes = []
        layer = self._text_layer(lyrics, self.state_key(lyrics, t), t)
        # 그림자의 옅은 가장자리는 빼고 실제로 보이는 부분만
        if bbox := _solid_bbox(layer):
            boxes.append(("가사", bbox))
        if self._overlay is not None and (bbox := _solid_bbox(self._overlay)):
            boxes.append(("곡 정보·앨범 아트", bbox))
        if self.style.progress_bar:
            x0, y0, w, h, _ = self._progress_geometry(0)
            boxes.append(("진행 바", (x0, y0, x0 + w, y0 + h)))
        if self.style.visualizer:
            x0, y0, w, h = self._viz_geometry()
            boxes.append(("음악 막대", (x0, y0, x0 + w, y0 + h)))
        return boxes

    def state_key(self, lyrics: Lyrics, t: float) -> tuple[int | None, int | None]:
        """화면의 가사 내용을 결정하는 값: (현재 줄, 다음 줄) 인덱스."""
        i = lyrics.index_at(t)
        return i, (self._next_index(lyrics, t, i) if self.style.show_next else None)

    def _frame(self, lyrics: Lyrics, t: float) -> tuple[Image.Image, bool]:
        """진행 바를 뺀 시각 t의 화면과, 그 이미지가 캐시와 공유되는지(고치면 안 되는지)."""
        s = self.style
        layer = self._text_layer(lyrics, self.state_key(lyrics, t), t)
        tc = self._last_change(lyrics, t)
        if s.fade > 0 and tc is not None and t - tc < s.fade:
            a = (t - tc) / s.fade
            prev_key = self.state_key(lyrics, tc - 1e-6)
            prev = self._text_layer(lyrics, prev_key, tc - 1e-6)
            d = self._slide_distance(lyrics, prev_key, self.state_key(lyrics, t))
            return self._composite(self.background_at(t), self._transition(prev, layer, a, d)), False
        if s.bg_zoom <= 0 and self._video is None and self._is_cached(layer):
            if self._static is None or self._static[0] is not layer:
                self._static = (layer, self._composite(self._bg, [(layer, 1.0, 0)]))
            return self._static[1], True
        return self._composite(self.background_at(t), [(layer, 1.0, 0)]), False

    def _transition(self, prev: Image.Image, cur: Image.Image, a: float, d: int) -> list[tuple]:
        """전환 a(0~1) 시점에 얹을 (레이어, 불투명도, 세로 이동) 목록. d는 slide 이동 거리."""
        s = self.style
        if s.transition == "slide":
            # 새 현재 줄은 이전 화면의 다음 줄 자리에서 제자리로 올라오고, 이전 화면은 같은
            # 거리만큼 위로 밀려난다. 겹쳐 보이지 않게 이전 화면은 절반 시간 안에 사라진다.
            e = 1 - (1 - a) ** 3  # 처음엔 빠르게, 끝에선 천천히
            return [(prev, max(0.0, 1 - 2 * e), -round(d * e)), (cur, e, round(d * (1 - e)))]
        # fade: 같은 자리에 글자가 겹쳐 보이지 않도록 앞 절반은 이전 가사가 사라지고,
        # 뒤 절반은 새 가사가 나타난다.
        if a < 0.5:
            return [(prev, 1 - a * 2, 0)]
        return [(cur, a * 2 - 1, 0)]

    def _composite(self, bg: Image.Image, parts: list[tuple]) -> Image.Image:
        """배경 위에 가사 레이어들을 (레이어, 불투명도 0~1, 세로 이동 px)대로, 앨범 아트·곡
        정보는 그대로 얹은 새 이미지."""
        out = bg.copy()
        for layer, alpha, dy in parts:
            self._paste(out, layer, alpha, dy)
        if self._overlay is not None:
            self._paste(out, self._overlay, 1.0)
        return out

    @staticmethod
    def _paste(out: Image.Image, layer: Image.Image, alpha: float, dy: int = 0) -> None:
        bbox = _bbox(layer)  # 글자가 있는 영역만 합성
        if bbox and alpha > 0:
            part = layer.crop(bbox)
            mask = part.getchannel("A")
            if alpha < 1:
                mask = mask.point(lambda v: round(v * alpha))
            out.paste(part, (bbox[0], bbox[1] + dy), mask)

    def _draw_info(self, meta: dict[str, str]) -> Image.Image | None:
        """곡 제목(굵게)과 가수 레이어. center는 info_y에 가운데로, card는 왼쪽 위에 작은 앨범 아트와
        함께. 그릴 게 없으면 None."""
        s = self.style
        blocks = [(text, font, size, color) for text, font, size, color in (
            (meta.get("ti", "").strip(), self._title_font, s.title_size, s.title_color),
            (meta.get("ar", "").strip(), self._artist_font, s.artist_size, s.artist_color),
        ) if text]
        card = s.info_layout == "card"
        art = self._cover_img if card else None
        if not s.show_info or not (blocks or art is not None):
            return None
        img = Image.new("RGBA", (s.width, s.height), (0, 0, 0, 0))
        draw = ImageDraw.Draw(img)
        cy = s.height * s.info_y
        if card:
            x = round(s.width * s.margin_x)
            if art is not None:
                size = s.card_cover_size
                img.paste(cover_fit(art.convert("RGB"), (size, size)), (x, round(cy - size / 2)),
                          _shape_mask("rounded", size, 0.12))
                x += size + round(size * 0.22)
            # 카드 글자는 한 줄씩: 길면 말줄임
            max_w = s.width * (1 - s.margin_x) - x - s.width * 0.15
            rows = [(_ellipsize(text, font, max_w), font, size, color)
                    for text, font, size, color in blocks]
        else:
            x = s.width / 2
            rows = [(row, font, size, color)
                    for text, font, size, color in blocks
                    for row in wrap(text, font, s.width * s.max_text_width)]
        heights = [size * s.line_spacing for _, _, size, _ in rows]
        y = cy - sum(heights) / 2
        for (row, font, size, color), h in zip(rows, heights):
            font.draw(draw, (x, y + h / 2), row, fill=color, anchor="lm" if card else "mm",
                      stroke_width=s.stroke_width, stroke_fill=s.stroke_color)
            y += h
        return add_shadow(img, s.shadow, s.shadow_blur, s.shadow_offset)

    def _use(self, lyrics: Lyrics) -> None:
        """다른 가사가 들어오면 캐시를 비운다."""
        if self._cache_owner is not lyrics:
            self._cache.clear()
            self._static = None
            self._cache_owner = lyrics
            info = self._draw_info(lyrics.meta)
            if self._cover is not None and info is not None:
                self._overlay = Image.alpha_composite(self._cover, info)
            else:
                self._overlay = info if info is not None else self._cover
            self._bounds = sorted({x for ln in lyrics.lines for x in (ln.start, ln.end)})

    def _text_layer(self, lyrics: Lyrics, key: tuple[int | None, int | None],
                    t: float) -> Image.Image:
        """시각 t에 보일 가사 레이어(RGBA, 투명 배경). 돌려받은 이미지를 고치지 말 것."""
        img = self._sung_layer(lyrics, key, t)
        i = key[0]
        if self.style.reveal == "typewriter" and i is not None:
            shown = self.revealed_chars(lyrics.lines[i], t)
            if shown < len(lyrics.lines[i].text):
                # 아직 안 나온 글자를 가린다: 현재 줄 없는 레이어 위에 나온 글자만 덮어쓴다
                band, mask = self._chars_mask(lyrics.lines[i], shown, soft=True)
                base = self._layer(lyrics, key, color=_HIDDEN)
                out = base.copy()
                out._shorts_bbox = _bbox(img)
                out.paste(img.crop(band), band[:2], mask)
                return out
        return img

    def revealed_chars(self, line, t: float) -> float:
        """typewriter에서 시각 t까지 나온 글자 수(소수 = 다음 글자가 나타나는 중)."""
        n = len(line.text)
        if n == 0:
            return 0.0
        interval = min(1 / self.style.reveal_cps, 0.6 * (line.end - line.start) / n)
        return n if interval <= 0 else min(float(n), max(0.0, (t - line.start) / interval))

    def _sung_layer(self, lyrics: Lyrics, key: tuple[int | None, int | None],
                    t: float) -> Image.Image:
        """현재 줄이 다 보이는 가사 레이어. 노래방 줄이면 부른 만큼 채운다."""
        i = key[0]
        if i is None or not lyrics.lines[i].marks:
            return self._layer(lyrics, key, color=self.style.text_color)
        # 노래방식: 안 부른 색 레이어와 부른 색 레이어를 진행 정도만큼 섞는다
        unsung = self._layer(lyrics, key, color=self.style.unsung_color)
        sung = self._layer(lyrics, key, color=self.style.text_color)
        line = lyrics.lines[i]
        done = line.sung_chars(t)
        if done >= len(line.text):
            return sung
        band, mask = self._chars_mask(line, done, soft=False)
        img = unsung.copy()
        img._shorts_bbox = _bbox(unsung)  # 노래방 합성은 글자 자리가 안 부른 레이어와 같다
        img.paste(sung.crop(band), band[:2], mask)
        return img

    def _chars_mask(self, line, chars: float, soft: bool) -> tuple[tuple, Image.Image]:
        """현재 줄 앞에서부터 chars 글자까지를 덮는 마스크와, 그 마스크가 놓일 띠 영역.

        글자가 있는 띠만 만든다(전체 화면 크기로 섞으면 느리다). soft=False면 걸친 글자를
        진행만큼 잘라 채우고(노래방), True면 걸친 글자 전체를 진행만큼 반투명하게(타자기).
        """
        s = self.style
        rows, _, _, font, size = self._block(line)
        h = size * 0.75 + s.stroke_width
        band = (0, max(0, int(rows[0][3] - h)), s.width, min(s.height, int(rows[-1][3] + h) + 1))
        mask = Image.new("L", (band[2], band[3] - band[1]), 0)
        draw = ImageDraw.Draw(mask)
        for row, offset, x0, y in rows:
            n = min(max(chars - offset, 0.0), len(row))
            if n <= 0:
                break
            whole = int(n)
            px = x0 + font.getlength(row[:whole])
            top, bottom = y - h - band[1], y + h - band[1]
            char_w = font.getlength(row[whole]) if whole < len(row) else 0.0
            if soft:
                if whole:
                    draw.rectangle((0, top, px, bottom), fill=255)
                if n > whole:  # 나타나는 중인 글자
                    draw.rectangle((px, top, px + char_w + s.stroke_width, bottom),
                                   fill=round(255 * (n - whole)))
            else:
                draw.rectangle((0, top, px + (n - whole) * char_w, bottom), fill=255)
        return band, mask

    def _is_cached(self, img: Image.Image) -> bool:
        return any(img is v for v in self._cache.values())

    def _layer(self, lyrics: Lyrics, key: tuple[int | None, int | None],
               color: Color) -> Image.Image:
        """현재 줄을 color로 그린 가사 레이어. 같은 키는 다시 그리지 않는다."""
        s = self.style
        self._use(lyrics)
        ck = (key, color)
        if ck not in self._cache:
            if len(self._cache) >= 8:
                self._cache.pop(next(iter(self._cache)))
            self._cache[ck] = add_shadow(self._draw_lyrics(lyrics, *key, color),
                                         s.shadow, s.shadow_blur, s.shadow_offset)
            self.layers_drawn += 1
        return self._cache[ck]

    def _current_rows(self, line) -> list[tuple[str, int, float, float]]:
        """현재 줄 본문을 줄바꿈한 결과: (글줄, text 안 시작 위치, 왼쪽 x, 가운데 y).

        보조 줄이 있으면 본문 + 보조 줄 블록 전체가 center_y에 가운데 오도록 본문을 올린다.
        """
        return self._block(line)[0]

    def _fit(self, text: str, font, size: int, path) -> tuple[list[str], object, int]:
        """text를 줄바꿈한다. max_rows보다 많이 나뉘면 글자를 5%씩(min_font_scale까지) 줄여
        다시 나눈다. 돌려주는 값: (글줄들, 쓴 폰트, 쓴 크기). 끝까지 안 맞으면 가장 작은 크기."""
        s = self.style
        key = (text, size, path)
        if key in self._fit_cache:
            return self._fit_cache[key]
        max_w = s.width * s.max_text_width
        rows = wrap(text, font, max_w)
        out = (rows, font, size)
        if s.max_rows > 0 and len(rows) > s.max_rows:
            floor = max(1, round(size * min(1.0, s.min_font_scale)))
            k = 0.95
            while True:
                smaller = max(floor, round(size * k))
                f = load_font_chain(path, smaller, s.fallback_font_paths)
                out = (wrap(text, f, max_w), f, smaller)
                if len(out[0]) <= s.max_rows or smaller <= floor:
                    break
                k -= 0.05
        self._fit_cache[key] = out
        return out

    def _block(self, line):
        """현재 줄 블록 배치: (본문 글줄들, 보조 글줄들 [(글자, 색, 가운데 y)], 블록 아래 끝 y,
        본문 폰트, 본문 글자 크기). 긴 줄은 max_rows에 맞춰 글자가 작아질 수 있다.
        줄바꿈 계산이 가볍지 않아(균형 맞추기) 줄마다 한 번만 한다."""
        if line not in self._blocks:
            self._blocks[line] = self._layout_block(line)
        return self._blocks[line]

    def _layout_block(self, line):
        s = self.style
        rows, font, size = self._fit(line.text, self._font, s.font_size, s.font_path)
        step = size * s.line_spacing
        main_h = step * (len(rows) - 1) + size
        # 보조 줄(발음·뜻)도 길면 각자 max_rows에 맞춰 줄인다
        sub_path = s.sub_font_path or s.font_path
        sub_blocks = [self._fit(sub, self._sub_font, s.sub_font_size, sub_path)
                      for sub in line.subs]
        sub_blocks = [b for b in sub_blocks if b[0]]
        total = main_h + sum(s.sub_gap + z * s.line_spacing * (len(b) - 1) + z
                             for b, _, z in sub_blocks)
        top = s.height * s.center_y - total / 2 + size / 2
        out = []
        offset = 0
        for k, row in enumerate(rows):
            offset = line.text.index(row, offset)
            out.append((row, offset, self._row_x(row, font), top + step * k))
            offset += len(row)
        bottom = top - size / 2 + main_h
        subs = []
        for n, (block, sub_font, z) in enumerate(sub_blocks):
            color = s.sub_colors[n % len(s.sub_colors)] if s.sub_colors else s.next_color
            sub_step = z * s.line_spacing
            y = bottom + s.sub_gap + z / 2
            for k, row in enumerate(block):
                subs.append((row, color, y + sub_step * k, sub_font))
            bottom = y + sub_step * (len(block) - 1) + z / 2
        return out, subs, bottom, font, size

    def _row_x(self, row: str, font) -> float:
        """글줄 왼쪽 끝 x."""
        s = self.style
        if s.text_align == "left":
            return s.width * s.margin_x
        return (s.width - font.getlength(row)) / 2

    def _put(self, draw, row: str, y: float, font, fill, stroke) -> None:
        """정렬에 맞춰 한 글줄을 그린다."""
        s = self.style
        if s.text_align == "left":
            font.draw(draw, (s.width * s.margin_x, y), row, fill=fill, anchor="lm", **stroke)
        else:
            font.draw(draw, (s.width / 2, y), row, fill=fill, anchor="mm", **stroke)

    def _last_change(self, lyrics: Lyrics, t: float) -> float | None:
        """t 이전에 화면 내용이 마지막으로 바뀐 시각(줄 시작/끝)."""
        self._use(lyrics)
        k = bisect_right(self._bounds, t) - 1
        return self._bounds[k] if k >= 0 else None

    def _next_top(self, lyrics: Lyrics, i: int | None) -> float:
        """현재 줄이 i일 때 다음 줄 미리보기 첫 글줄의 가운데 y."""
        s = self.style
        bottom = s.height * s.center_y + s.font_size / 2
        if i is not None:
            bottom = self._block(lyrics.lines[i])[2]
        return bottom + s.line_gap + s.next_font_size / 2

    def _slide_distance(self, lyrics: Lyrics, prev_key, cur_key) -> int:
        """slide 전환에서 새 현재 줄이 올라오는 거리: 이전 화면의 다음 줄 자리 → 현재 줄 자리."""
        s = self.style
        i = cur_key[0]
        if i is None:
            return round(s.font_size / 2 + s.line_gap + s.next_font_size / 2)
        return round(self._next_top(lyrics, prev_key[0])
                     - self._current_rows(lyrics.lines[i])[0][3])

    def _draw_lyrics(self, lyrics: Lyrics, i: int | None, nxt: int | None,
                     color: Color) -> Image.Image:
        s = self.style
        img = Image.new("RGBA", (s.width, s.height), (0, 0, 0, 0))
        draw = ImageDraw.Draw(img)

        stroke = {"stroke_width": s.stroke_width, "stroke_fill": s.stroke_color}

        # 현재 줄 블록은 center_y에 가운데 맞춤, 다음 줄 블록은 그 아래에 붙인다.
        if i is not None:
            rows, subs, _, font, _ = self._block(lyrics.lines[i])
            if color != _HIDDEN:  # 타자기 효과의 "현재 줄 숨김" 레이어에도 보조 줄은 그린다
                for row, _, _, y in rows:
                    self._put(draw, row, y, font, color, stroke)
            for row, sub_color, y, sub_font in subs:
                self._put(draw, row, y, sub_font, sub_color, stroke)
        if nxt is not None:
            rows, font, size = self._fit(lyrics.lines[nxt].text, self._next_font,
                                         s.next_font_size, s.font_path)
            step = size * s.line_spacing
            top = self._next_top(lyrics, i)
            for k, row in enumerate(rows):
                self._put(draw, row, top + step * k, font, s.next_color, stroke)
        return img

    def _progress_geometry(self, progress: float) -> tuple[int, int, int, int, int]:
        """진행 바의 (왼쪽 x, 위 y, 폭, 높이, 채운 폭)."""
        s = self.style
        w = round(s.width * s.progress_width)
        filled = round(w * min(1.0, max(0.0, progress)))
        h = min(s.progress_height, s.height)
        y0 = min(max(0, s.height - s.progress_bottom - h), s.height - h)  # 화면 밖으로 안 나가게
        return self._bar_x(w), y0, w, h, filled

    def _draw_progress(self, img: Image.Image, progress: float, dy: int = 0) -> None:
        s = self.style
        x0, y0, w, h, filled = self._progress_geometry(progress)
        y0 -= dy
        draw = ImageDraw.Draw(img)
        draw.rectangle((x0, y0, x0 + w - 1, y0 + h - 1), fill=s.progress_track)
        if filled:
            draw.rectangle((x0, y0, x0 + filled - 1, y0 + h - 1), fill=s.progress_color)

    def _viz_geometry(self) -> tuple[int, int, int, int]:
        """음악 막대 영역의 (왼쪽 x, 위 y, 폭, 높이)."""
        s = self.style
        w = round(s.width * s.viz_width)
        h = max(1, min(s.viz_height, s.height))
        y0 = min(max(0, s.height - s.viz_bottom - h), s.height - h)
        return self._bar_x(w), y0, w, h

    def _bar_x(self, w: int) -> int:
        """진행 바·음악 막대 왼쪽 x: 가운데 정렬이면 가운데, left면 가사와 같은 왼쪽 여백."""
        s = self.style
        return round(s.width * s.margin_x) if s.text_align == "left" else (s.width - w) // 2

    def _draw_viz(self, img: Image.Image, levels, dy: int = 0) -> None:
        """막대를 바닥에서 위로. 소리가 없어도 2px짜리 바닥 막대는 남겨 자리를 보여준다."""
        s = self.style
        x0, y0, w, h = self._viz_geometry()
        n = len(levels)
        if not n:
            return
        slot = w / n
        bar = max(1.0, slot * (1 - s.viz_gap))
        bottom = y0 + h - dy
        draw = ImageDraw.Draw(img)
        for i, v in enumerate(levels):
            bh = max(2, round(min(1.0, max(0.0, float(v))) * h))
            left = x0 + i * slot + (slot - bar) / 2
            draw.rectangle((round(left), bottom - bh, round(left + bar) - 1, bottom - 1),
                           fill=s.viz_color)

    @staticmethod
    def _next_index(lyrics: Lyrics, t: float, current: int | None) -> int | None:
        """현재 줄 다음에 올 줄. 쉬는 구간이면 곧 나올 줄을 미리 보여준다."""
        if current is not None:
            j = current + 1
        else:
            j = next((k for k, ln in enumerate(lyrics.lines) if ln.start > t), None)
        if j is None or j >= len(lyrics.lines):
            return None
        return j
