"""음원 + 가사 텍스트 → 타이밍이 맞춰진 LRC (자동).

    pip install faster-whisper
    python3 tools/autosync.py 노래.mp3 가사.txt --sub 발음.txt --sub 뜻.txt -o 노래.lrc

음성 인식(faster-whisper)으로 단어마다 불리는 시각을 얻고, 가사 텍스트와 글자 단위로 맞대어
줄 시작 시각과 노래방용 단어 시각을 정한다(shorts/align.py). 인식이 틀린 글자는 무시하므로
가사 텍스트만 정확하면 된다. --sub 파일은 가사와 줄 수가 같아야 하고, 같은 시각의 보조 줄로 들어간다.
"""

from __future__ import annotations

import argparse
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

from shorts.autosync import make_lrc, read_lines  # noqa: E402


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("audio")
    ap.add_argument("lyrics", help="가사 텍스트(한 줄에 한 줄, 빈 줄 무시)")
    ap.add_argument("--sub", action="append", default=[], help="보조 줄 파일(발음·번역). 여러 번 가능")
    ap.add_argument("--language", default="ja", help="노래 언어 코드(ja, ko, en ...)")
    ap.add_argument("--model", default="medium", help="whisper 모델(small은 빠르고 덜 정확)")
    ap.add_argument("--title")
    ap.add_argument("--artist")
    ap.add_argument("-o", "--out", required=True)
    args = ap.parse_args()

    try:
        text, missing = make_lrc(args.audio, read_lines(args.lyrics), [read_lines(p) for p in args.sub],
                                 args.title, args.artist, args.language, args.model)
    except (ValueError, ImportError) as e:
        raise SystemExit(str(e)) from None
    with open(args.out, "w", encoding="utf-8") as f:
        f.write(text)
    n = len(read_lines(args.lyrics))
    print(f"{args.out}  ({n}줄" + (f", 인식 못 해 앞뒤로 추정한 줄: {missing}" if missing else "") + ")")

if __name__ == "__main__":
    main()
