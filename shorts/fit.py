"""영상을 정해진 파일 크기 안에 맞춘다(구글 드라이브·메신저 업로드 제한용).

1) 원래 해상도로 목표 크기에 맞는 비트레이트를 계산해 2패스 인코딩
2) 그 비트레이트가 글자가 깨질 만큼 낮으면 해상도를 2/3로 낮춰 다시 계산
3) 그래도 모자라면 같은 길이의 조각 여러 개로 나눔(조각마다 크기 제한 안)
결과 파일이 목표보다 크면 비트레이트를 10%씩 줄여 다시 만든다.
"""

from __future__ import annotations

import json
import math
import os
import subprocess
import tempfile

# 1080x1920 세로 가사 영상에서 글자가 뭉개지지 않는 최소 영상 비트레이트(bps). 화면 크기에 비례해 씀
MIN_VIDEO_BPS_1080 = 220_000
AUDIO_BPS = 96_000


def probe(path: str) -> tuple[float, int, int, bool]:
    """(길이 초, 가로, 세로, 소리 있음)"""
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries",
                          "format=duration:stream=codec_type,width,height", "-of", "json", path],
                         capture_output=True, text=True)
    if out.returncode != 0:
        raise ValueError(f"영상을 읽지 못했습니다: {path}\n{out.stderr.strip()}")
    info = json.loads(out.stdout)
    video = next(s for s in info["streams"] if s["codec_type"] == "video")
    has_audio = any(s["codec_type"] == "audio" for s in info["streams"])
    return float(info["format"]["duration"]), video["width"], video["height"], has_audio


def min_video_bps(width: int, height: int) -> int:
    return round(MIN_VIDEO_BPS_1080 * (width * height) / (1080 * 1920))


def plan(duration: float, width: int, height: int, max_bytes: int, has_audio: bool = True):
    """(조각 수, 가로, 세로, 영상 비트레이트). 가능한 한 원래 해상도·한 파일로."""
    audio = AUDIO_BPS if has_audio else 0
    budget = max_bytes * 8 * 0.96  # mp4 머리말 등 여유
    sizes = [(width, height), (_even(width * 2 / 3), _even(height * 2 / 3))]
    for w, h in sizes:
        vbps = budget / duration - audio
        if vbps >= min_video_bps(w, h):
            return 1, w, h, int(vbps)
    w, h = sizes[-1]
    need = min_video_bps(w, h) + audio
    parts = math.ceil(duration * need / budget)
    return parts, w, h, int(budget / (duration / parts) - audio)


def _even(v: float) -> int:
    return max(2, int(round(v / 2)) * 2)


def _encode(src: str, out: str, start: float, length: float, w: int, h: int, vbps: int,
            has_audio: bool, workdir: str) -> None:
    common = ["-ss", f"{start:.3f}", "-t", f"{length:.3f}", "-i", src,
              "-vf", f"scale={w}:{h}", "-c:v", "libx264", "-preset", "medium",
              "-b:v", str(vbps), "-maxrate", str(int(vbps * 1.5)), "-bufsize", str(vbps * 2),
              "-pix_fmt", "yuv420p"]
    log = os.path.join(workdir, "pass")
    subprocess.run(["ffmpeg", "-y", "-v", "error", *common, "-pass", "1", "-passlogfile", log,
                    "-an", "-f", "mp4", os.devnull], check=True)
    audio = ["-c:a", "aac", "-b:a", str(AUDIO_BPS)] if has_audio else ["-an"]
    subprocess.run(["ffmpeg", "-y", "-v", "error", *common, "-pass", "2", "-passlogfile", log,
                    *audio, "-movflags", "+faststart", out], check=True)


def fit(src: str, max_bytes: int, out: str | None = None) -> list[str]:
    """src를 max_bytes 안으로 맞춘 파일 경로들(조각이면 여러 개)."""
    duration, width, height, has_audio = probe(src)
    parts, w, h, vbps = plan(duration, width, height, max_bytes, has_audio)
    root = os.path.splitext(out or os.path.splitext(src)[0] + ".small.mp4")[0]
    paths = [f"{root}.mp4"] if parts == 1 else [f"{root}.part{k}.mp4" for k in range(1, parts + 1)]
    length = duration / parts
    with tempfile.TemporaryDirectory() as work:
        for k, path in enumerate(paths):
            rate = vbps
            for _ in range(5):
                _encode(src, path, k * length, length, w, h, rate, has_audio, work)
                if os.path.getsize(path) <= max_bytes:
                    break
                rate = int(rate * 0.9)
            else:
                raise RuntimeError(f"{path}: {max_bytes / 1e6:.1f}MB 안으로 맞추지 못했습니다")
    return paths
