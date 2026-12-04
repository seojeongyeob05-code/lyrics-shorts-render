"""스타일 프리셋: JSON 파일로 Style 값을 바꿔 끼운다.

    {"text_color": "#FFE066", "font_size": 80, "center_y": 0.62}

- 색은 "#RRGGBB" 또는 [r, g, b]
- font_path가 상대 경로면 JSON 파일 위치 기준
- 적지 않은 값은 Style 기본값
- "extends": "neon" 으로 다른 프리셋을 이어받을 수 있다
"""

from __future__ import annotations

import dataclasses
import json
import os
import typing

from .frame import ALIGNS, COVER_SHAPES, INFO_LAYOUTS, REVEALS, TRANSITIONS, Style

PRESET_DIR = os.path.join(os.path.dirname(__file__), "presets")
_FIELDS = {f.name: f for f in dataclasses.fields(Style)}
_HINTS = typing.get_type_hints(Style)


def list_presets() -> list[str]:
    return sorted(n[:-5] for n in os.listdir(PRESET_DIR) if n.endswith(".json"))


def _resolve(name_or_path: str) -> str:
    if os.path.isfile(name_or_path):
        return name_or_path
    path = os.path.join(PRESET_DIR, f"{name_or_path}.json")
    if os.path.isfile(path):
        return path
    raise ValueError(f"스타일을 찾을 수 없습니다: {name_or_path!r} "
                     f"(내장 프리셋: {', '.join(list_presets())} 또는 JSON 파일 경로)")


# 투명도(#RRGGBBAA)를 쓸 수 있는 색: 투명 레이어에 그리는 글자 색만
ALPHA_OK = {"text_color", "next_color", "unsung_color", "stroke_color", "title_color",
            "artist_color", "sub_colors"}


def _color(key: str, value) -> tuple[int, ...]:
    alpha_ok = key in ALPHA_OK
    if isinstance(value, str) and value.startswith("#") and len(value) in (7, 9):
        try:
            rgb = tuple(int(value[i:i + 2], 16) for i in range(1, len(value), 2))
            if len(rgb) == 3 or alpha_ok:
                return rgb
        except ValueError:
            pass
    elif (isinstance(value, list) and (len(value) == 3 or (alpha_ok and len(value) == 4))
          and all(isinstance(c, int) and 0 <= c <= 255 for c in value)):
        return tuple(value)
    form = "\"#RRGGBB\", \"#RRGGBBAA\"(투명도), [r, g, b]" if alpha_ok else "\"#RRGGBB\" 또는 [r, g, b]"
    raise ValueError(f"{key}: 색은 {form} 형식이어야 합니다 (받은 값: {value!r})")


def _convert(key: str, value, base_dir: str):
    hint = _HINTS[key]
    if key == "bg_gradient" and value is None:
        return None
    if key.endswith("_color") or key in ("progress_track", "bg_gradient"):
        return _color(key, value)
    if key == "sub_colors":
        if not isinstance(value, list) or not value:
            raise ValueError(f"{key}: 색 목록이어야 합니다. 예: [\"#FFE066\", \"#FFFFFF\"]")
        return tuple(_color(key, v) for v in value)
    if key == "reveal":
        if value not in REVEALS:
            raise ValueError(f"{key}: {', '.join(REVEALS)} 중 하나여야 합니다 (받은 값: {value!r})")
        return value
    if key == "transition":
        if value not in TRANSITIONS:
            raise ValueError(f"{key}: {', '.join(TRANSITIONS)} 중 하나여야 합니다 (받은 값: {value!r})")
        return value
    if key == "cover_shape":
        if value not in COVER_SHAPES:
            raise ValueError(f"{key}: {', '.join(COVER_SHAPES)} 중 하나여야 합니다 (받은 값: {value!r})")
        return value
    if key in ("text_align", "info_layout"):
        allowed = ALIGNS if key == "text_align" else INFO_LAYOUTS
        if value not in allowed:
            raise ValueError(f"{key}: {', '.join(allowed)} 중 하나여야 합니다 (받은 값: {value!r})")
        return value
    if key == "fallback_font_paths":
        if not isinstance(value, list) or not all(isinstance(v, str) for v in value):
            raise ValueError(f"{key}: 폰트 파일 경로 목록이어야 합니다")
        return tuple(os.path.normpath(os.path.join(base_dir, os.path.expanduser(v))) for v in value)
    if key.endswith("font_path"):
        if value is None:
            return None
        return os.path.normpath(os.path.join(base_dir, os.path.expanduser(value)))
    if hint is bool:
        if not isinstance(value, bool):
            raise ValueError(f"{key}: true/false 여야 합니다 (받은 값: {value!r})")
        return value
    if hint is int:
        if isinstance(value, bool) or not isinstance(value, int):
            raise ValueError(f"{key}: 정수여야 합니다 (받은 값: {value!r})")
        if key == "max_rows" and value < 0:
            raise ValueError(f"{key}: 0(끔) 이상이어야 합니다 (받은 값: {value!r})")
        return value
    if hint is float:
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise ValueError(f"{key}: 숫자여야 합니다 (받은 값: {value!r})")
        if key == "min_font_scale" and not 0 < value <= 1:
            raise ValueError(f"{key}: 0보다 크고 1 이하여야 합니다 (받은 값: {value!r})")
        return float(value)
    return value


def load_style(name_or_path: str, _seen: tuple[str, ...] = ()) -> Style:
    """내장 프리셋 이름이나 JSON 파일 경로로 Style을 만든다."""
    path = os.path.abspath(_resolve(name_or_path))
    if path in _seen:
        raise ValueError(f"extends가 순환합니다: {' → '.join(_seen + (path,))}")
    with open(path, encoding="utf-8") as f:
        try:
            data = json.load(f)
        except json.JSONDecodeError as e:
            raise ValueError(f"{path}: JSON 형식 오류 ({e})") from None
    return style_from_dict(data, os.path.dirname(path), path, _seen + (path,))


def style_from_dict(data, base_dir: str, where: str = "스타일",
                    _seen: tuple[str, ...] = ()) -> Style:
    """{"text_color": ...} 같은 dict로 Style을 만든다. 상대 경로는 base_dir 기준."""
    if not isinstance(data, dict):
        raise ValueError(f"{where}: 최상위는 {{...}} 객체여야 합니다")
    data = dict(data)
    if "extends" in data:
        ext = data.pop("extends")
        local = os.path.join(base_dir, ext)
        base = load_style(local if os.path.isfile(local) else ext, _seen)
    else:
        base = Style()
    data.pop("description", None)
    unknown = sorted(set(data) - set(_FIELDS))
    if unknown:
        raise ValueError(f"{where}: 알 수 없는 항목 {', '.join(unknown)} "
                         f"(쓸 수 있는 항목: {', '.join(_FIELDS)})")
    return dataclasses.replace(base, **{k: _convert(k, v, base_dir) for k, v in data.items()})
