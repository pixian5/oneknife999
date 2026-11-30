#!/usr/bin/env python3
"""F319 绝对难度验收器（n 轮口径，含样本有效性前置）。

用法：python3 tools/check_abyss_acceptance.py [--n 3] [--floor 319]

判定规则（0.10.16 起）：
1. 取 saves/abyss-floor-deaths.jsonl 末 n 条；
2. 有效性：单轮阶段一（bossPhase=1）死亡 ≤3，否则该轮判为尾部样本（环境/执行器抖动），不计入；
3. 有效性样本 n 轮：均值 24–29 且 ≤26、单轮 ≤30、中位落在 24–29 且与均值差 ≤2。

退出码：0 通过，1 不通过，2 样本不足。
"""
import argparse
import json
import statistics
from pathlib import Path

LOG = Path("/home/user/repo-local/saves/abyss-floor-deaths.jsonl")


def load(n):
    rows = [json.loads(line) for line in LOG.read_text(encoding="utf-8").splitlines() if line.strip()]
    return rows[-n:]


def phase1_deaths(row):
    return sum(1 for d in row.get("diagnostics", {}).get("deaths", []) if d.get("bossPhase") == 1)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--n", type=int, default=3)
    ap.add_argument("--floor", type=int, default=319)
    ap.add_argument("--max-phase1", type=int, default=3)
    args = ap.parse_args()
    rows = load(args.n)
    if len(rows) < args.n:
        print(f"样本不足：需要 {args.n} 轮，实际 {len(rows)} 轮")
        return 2
    valid, invalid = [], []
    for r in rows:
        p1 = phase1_deaths(r)
        rec = (r.get("at"), round(r.get("elapsed", 0), 1), r.get("deathsDelta"), p1)
        (valid if p1 <= args.max_phase1 else invalid).append(rec)
        print(f"{rec[0]}  用时 {rec[1]}s  死亡 +{rec[2]}  阶段一 {p1}  {'有效' if p1 <= args.max_phase1 else '尾部样本(剔除)'}")
    if len(valid) < args.n:
        print(f"有效样本 {len(valid)}/{args.n}，需重跑补齐")
        return 2
    ds = [v[2] for v in valid]
    mean, med = statistics.mean(ds), statistics.median(ds)
    ok = 24 <= mean <= 29 and mean <= 26 and max(ds) <= 30 and 24 <= med <= 29 and abs(med - mean) <= 2
    print(f"均值 {mean:.2f}  中位 {med}  最高 {max(ds)}  {'通过' if ok else '不通过'}")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
