"""쇼츠로 자를 구간 추천: 반복되는 가사(후렴)가 많이 들어 있고 소리가 큰 구간.

점수 = 구간 안에서 시작하는 줄마다 (반복 횟수 - 1) 합 → 0~1로 맞춘 뒤 0.7
     + 구간 평균 음량(곡 전체 대비 0~1) 0.3
구간 시작은 줄 시작 0.4초 전(앞 소리가 살짝 들어가게), 끝 직전에 새 줄이 나오면 그 줄 전에 끝낸다. 서로 겹치지 않게 점수 높은 순으로 고른다.
"""

from __future__ import annotations

import difflib
import unicodedata
from dataclasses import dataclass

import numpy as np

from .lrc import Lyrics

LEAD_IN = 0.4  # 줄 시작보다 이만큼 앞에서 자른다
CUT_MIN = 1.5  # 구간 끝 이 시간 안에 새 줄이 시작하면 그 줄 전에 끝낸다(나오자마자 잘리지 않게)


def trim_end(lyrics: Lyrics, start: float, duration: float) -> float:
    """구간 끝 직전(CUT_MIN 안)에 시작해 구간 밖까지 이어지는 줄이 있으면 그 줄 시작에서 끝나도록 줄인 길이."""
    end = start + duration
    for ln in lyrics.lines:
        if ln.text.strip() and start < ln.start < end < ln.end and end - ln.start < CUT_MIN:
            return round(ln.start - start, 2)
    return duration


@dataclass
class Highlight:
    start: float
    duration: float
    score: float
    repeated: int  # 구간 안의 반복 줄 수
    first_line: str


def _key(text: str) -> str:
    """비교용: 부호·띄어쓰기 빼고, 가타카나→히라가나, 소문자."""
    out = []
    for c in unicodedata.normalize("NFKC", text).lower():
        if c.isalnum():
            o = ord(c)
            out.append(chr(o - 0x60) if 0x30A1 <= o <= 0x30F6 else c)
    return "".join(out)


def repeat_counts(lyrics: Lyrics, similar: float = 0.85) -> list[int]:
    """줄마다 곡 안에서 (거의) 같은 줄이 몇 번 나오는지."""
    keys = [_key(ln.text) for ln in lyrics.lines]
    counts = []
    for k in keys:
        n = sum(1 for other in keys if other and k and (
            other == k or difflib.SequenceMatcher(None, k, other).ratio() >= similar))
        counts.append(n)
    return counts


def loudness(pcm: np.ndarray, sample_rate: int) -> np.ndarray:
    """1초마다 소리 크기(RMS를 곡 전체에서 0~1로)."""
    n = len(pcm) // sample_rate
    if n == 0:
        return np.zeros(0)
    rms = np.sqrt((pcm[:n * sample_rate].reshape(n, sample_rate) ** 2).mean(axis=1))
    lo, hi = np.percentile(rms, 10), np.percentile(rms, 95)
    return np.clip((rms - lo) / (hi - lo), 0, 1) if hi > lo else np.zeros(n)


def suggest(lyrics: Lyrics, duration: float = 30.0, count: int = 3,
            loud: np.ndarray | None = None, song_end: float | None = None) -> list[Highlight]:
    """점수 높은 구간 count개(서로 겹치지 않음), 점수 순."""
    lines = lyrics.lines
    if not lines:
        return []
    reps = repeat_counts(lyrics)
    end_limit = song_end if song_end is not None else lines[-1].end

    def inside(start: float, end: float) -> list[int]:
        # 구간 안에서 시작하는 줄(끝나기 1초 전까지) — 줄 끝은 다음 줄 시작까지라 끝으로 따지면 너무 엄격
        return [k for k, ln in enumerate(lines) if start <= ln.start < end - 1.0]

    best_rep = max(1, max(sum(reps[k] - 1 for k in inside(max(0.0, ln.start - LEAD_IN),
                                                           ln.start - LEAD_IN + duration))
                          for ln in lines))
    cands = []
    for ln in lines:
        start = max(0.0, ln.start - LEAD_IN)
        if start + duration > end_limit + 1e-6 and start > 0:
            start = max(0.0, end_limit - duration)  # 끝에 걸리면 곡 끝에 맞춰 당김
        end = start + duration
        ins = inside(start, end)
        rep = sum(reps[k] - 1 for k in ins)
        score = 0.7 * rep / best_rep
        if loud is not None and len(loud):
            a, b = int(start), max(int(start) + 1, min(len(loud), int(np.ceil(end))))
            score += 0.3 * float(np.mean(loud[a:b])) if a < len(loud) else 0.0
        length = trim_end(lyrics, start, min(duration, end_limit - start))
        cands.append(Highlight(round(start, 2), round(length, 2),
                               round(score, 3), sum(1 for k in ins if reps[k] > 1),
                               lines[ins[0]].text if ins else ""))
    chosen: list[Highlight] = []
    for c in sorted(cands, key=lambda h: (-h.score, h.start)):
        if all(c.start + c.duration <= h.start or h.start + h.duration <= c.start for h in chosen):
            chosen.append(c)
        if len(chosen) == count:
            break
    return chosen
