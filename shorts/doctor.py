"""`python3 -m shorts doctor`: 이 컴퓨터에서 무엇이 되고 무엇이 안 되는지 한눈에.

새 컴퓨터(또는 새 작업 환경)에서 처음 돌릴 때 ffmpeg·폰트·선택 설치 패키지를 한 번에 확인한다.
꼭 필요한 것이 빠지면 종료 코드 1.
"""

from __future__ import annotations

import importlib.util
import shutil
import sys
import unicodedata

from . import text


def _has_module(name: str) -> bool:
    try:
        return importlib.util.find_spec(name) is not None
    except (ImportError, ValueError):
        return False


def checks(which=shutil.which, has_module=_has_module, find_font=None) -> list[tuple[str, bool, bool, str]]:
    """[(항목, 되는지, 꼭 필요한지, 설명 또는 고치는 법)]"""
    if find_font is None:
        def find_font(lang):
            if lang == "ko":
                try:
                    return text.find_korean_font()
                except FileNotFoundError:
                    return None
            return text._find_font(lang)
    out = []
    for tool in ("ffmpeg", "ffprobe"):
        path = which(tool)
        out.append((tool, bool(path), True, path or "영상을 만들려면 필요해요 — 설치: https://ffmpeg.org"))
    ko = find_font("ko")
    out.append(("한글 폰트", bool(ko), True,
                ko or f"한글이 네모로 나와요 — 나눔고딕이나 Noto Sans CJK를 설치하거나 {text.FONT_ENV}=폰트경로"))
    ja = find_font("ja")
    out.append(("일본어 폰트", bool(ja), False,
                ja or "일본어 가사가 네모로 나올 수 있어요 — Noto Sans CJK 설치 또는 스타일에 font_path"))
    out.append(("faster-whisper", has_module("faster_whisper"), False,
                "make 자동 싱크 가능" if has_module("faster_whisper")
                else "make의 자동 싱크(음성 인식)에 필요 — pip install faster-whisper"))
    out.append(("pykakasi", has_module("pykakasi"), False,
                "일본어 발음 검사·한자 읽기 가능" if has_module("pykakasi")
                else "일본어 발음 검사(tools/pron.py, make --pron)에 필요 — pip install pykakasi"))
    return out


def _width(s: str) -> int:
    """터미널에서 차지하는 칸 수(한글·한자는 2칸)."""
    return sum(2 if unicodedata.east_asian_width(c) in "WF" else 1 for c in s)


def run(stream=None, **kw) -> int:
    """점검 결과를 쓰고 종료 코드(꼭 필요한 것이 빠지면 1)를 돌려준다."""
    stream = stream or sys.stdout
    rows = checks(**kw)
    width = max(_width(name) for name, *_ in rows)
    for name, ok, required, note in rows:
        mark = "✓" if ok else ("✗" if required else "–")
        stream.write(f"{mark} {name}{' ' * (width - _width(name))}  {note}\n")
    missing = [name for name, ok, required, _ in rows if required and not ok]
    optional = [name for name, ok, required, _ in rows if not required and not ok]
    if missing:
        stream.write(f"꼭 필요한 것이 빠졌어요: {', '.join(missing)}\n")
    elif optional:
        stream.write(f"영상은 만들 수 있어요. 없어도 되는 것: {', '.join(optional)}\n")
    else:
        stream.write("모두 준비됐어요\n")
    return 1 if missing else 0
