"""음원 + 가사 텍스트 → 타이밍이 맞춰진 LRC (음성 인식 faster-whisper + shorts.align)."""

from __future__ import annotations

import subprocess

from .align import align_lines, to_lrc


def read_lines(path: str) -> list[str]:
    with open(path, encoding="utf-8-sig") as f:
        return [line.strip() for line in f if line.strip()]


def transcribe(path: str, model_name: str = "medium", language: str = "ja") -> list[dict]:
    """음원 → [{"start", "end", "word"}, ...]. faster-whisper가 필요하다."""
    try:
        import numpy as np
        from faster_whisper import WhisperModel
    except ImportError as e:
        raise ImportError("자동 싱크에 faster-whisper가 필요합니다: pip install faster-whisper") from e
    pcm = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", "16000",
                          "-f", "f32le", "-"], capture_output=True, check=True).stdout
    model = WhisperModel(model_name, device="cpu", compute_type="int8")
    segments, _ = model.transcribe(np.frombuffer(pcm, np.float32), language=language,
                                   word_timestamps=True, vad_filter=False, beam_size=5,
                                   condition_on_previous_text=False)
    return [{"start": w.start, "end": w.end, "word": w.word} for seg in segments for w in seg.words]


def make_lrc(audio: str, lines: list[str], subs: list[list[str]] | None = None,
             title: str | None = None, artist: str | None = None, language: str = "ja",
             model: str = "medium", transcribe_fn=None) -> tuple[str, list[int]]:
    """(LRC 글, 인식 못 해 앞뒤로 추정한 줄 번호들). subs는 보조 줄 파일들의 줄 목록."""
    subs = subs or []
    for k, sub in enumerate(subs, 1):
        if len(sub) != len(lines):
            raise ValueError(f"보조 줄 {k}: {len(sub)}줄 — 가사({len(lines)}줄)와 줄 수가 달라요")
    aligned = align_lines(lines, (transcribe_fn or transcribe)(audio, model, language))
    missing = [i + 1 for i, ln in enumerate(aligned) if not ln.marks]
    meta = {k: v for k, v in (("ti", title), ("ar", artist)) if v}
    grouped = [list(g) for g in zip(*subs)] if subs else None
    return to_lrc(aligned, subs=grouped, meta=meta), missing
