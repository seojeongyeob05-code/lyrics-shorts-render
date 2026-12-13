"""웹 스튜디오용 역추정 표 내보내기: data/inverse_table.npz -> web/inverse.json

python3 tools/export_web_table.py
"""
import json
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from voiceanalysis.inverse import Inverter, FEATS  # noqa: E402

OUT = os.path.join(os.path.dirname(__file__), "..", "web", "inverse.json")


def main():
    inv = Inverter()
    rows = []
    for p, x, d in zip(inv.P, inv.X, inv.dbrel):
        rows.append([round(float(v), 3) for v in p] + [round(float(v), 3) for v in x] + [round(float(d), 3)])
    data = {"cols": ["ct", "ta", "lca", "ps", "base", *FEATS, "dbrel"],
            "coef": [float(c) for c in inv.coef], "rows": rows}
    with open(OUT, "w") as f:
        json.dump(data, f, separators=(",", ":"))
    print(OUT, len(rows), "rows", os.path.getsize(OUT) // 1024, "KB")


if __name__ == "__main__":
    main()
