#!/usr/bin/env python3
"""深渊层绝对难度验收器（0.10.20 起按层配带）。

用法：
    python3 tools/check_abyss_acceptance.py --floor 321 --n 3
    python3 tools/check_abyss_acceptance.py --floors 321-330 --n 1
    python3 tools/check_abyss_acceptance.py --print-bands

带规则（用户 2026-12-02 定死，不再逐轮询问）：
    - 强层 = sting 层（f % 4 == 3，危险区跟脚必中）：均值 25–27，单轮 ≤28
    - 弱层 = 其余三种危险区（crack/logs/devour，落点随机）：均值 20–28，单轮 ≤29
    - 首领层（f % 10 == 0）若同时是 sting 层按强层，否则按弱层
    - F319 保留 0.10.16 的旧口径（均值 24–26、单轮 ≤30、中位 24–29 且与均值差 ≤2）

有效性：
  - F319 沿用 0.10.16 口径：阶段一死亡 ≤3 才算有效（11 分钟层的尾部样本检测）。
  - F321 起：20 分钟级长层里阶段一 5–6 死属正常压力，只作信息展示；有效性 = 该轮 completed。
超时只告警，不计无效。
退出码：0 全过；1 有不通过；2 样本不足。
"""
import argparse
import json
import statistics
from pathlib import Path

LOG = Path("/home/user/repo-local/saves/abyss-floor-deaths.jsonl")

# 强层/弱层带（0.10.20 定死）
STRONG_BAND = {"min_mean": 25.0, "max_mean": 27.0, "max_single": 28, "kind": "强层(sting)"}
WEAK_BAND = {"min_mean": 20.0, "max_mean": 28.0, "max_single": 29, "kind": "弱层(随机落点)"}
# 逐层覆盖（空 = 全按 f%4 规则推导）
BAND_OVERRIDES = {}


def band_for(floor):
    """按层返回验收带；规则见文件头。"""
    if floor in BAND_OVERRIDES:
        return BAND_OVERRIDES[floor]
    if floor == 319:
        return {"min_mean": 24.0, "max_mean": 26.0, "max_single": 30, "kind": "F319 旧口径",
                "median_band": (24, 29), "median_delta": 2}
    return dict(STRONG_BAND if floor % 4 == 3 else WEAK_BAND)


def load_rows():
    return [json.loads(line) for line in LOG.read_text(encoding="utf-8").splitlines() if line.strip()]


def phase1_deaths(row):
    return sum(1 for d in row.get("diagnostics", {}).get("deaths", []) if d.get("bossPhase") == 1)


def is_valid(row, floor, max_phase1):
    """F319 用阶段一 ≤3 的旧判据；F321 起只看是否正常通关。"""
    if floor <= 320:
        return phase1_deaths(row) <= max_phase1
    return bool(row.get("completed"))


def check_floor(rows, floor, n, max_phase1, verbose=True):
    """返回 (判定, 明细字符串)。判定：pass / fail / short。"""
    samples = [r for r in rows if int(r.get("floor") or 0) == floor][-n:]
    band = band_for(floor)
    if len(samples) < n:
        return "short", f"样本不足（{len(samples)}/{n}）"
    valid, lines = [], []
    for r in samples:
        p1 = phase1_deaths(r)
        ok = is_valid(r, floor, max_phase1)
        lines.append(f"    {r.get('at')}  用时 {round(float(r['elapsed']), 1)}s  死亡 +{r['deathsDelta']}  阶段一 {p1}  {'有效' if ok else '尾部样本'}")
        if ok:
            valid.append((r["deathsDelta"], round(float(r["elapsed"]), 1)))
    if len(valid) < n:
        return "short", "\n".join(lines + [f"    有效样本 {len(valid)}/{n}，需重跑补齐"])
    ds = [d for d, _ in valid]
    mean = statistics.mean(ds)
    med = statistics.median(ds)
    ok = band["min_mean"] <= mean <= band["max_mean"] and max(ds) <= band["max_single"]
    if "median_band" in band:
        lo, hi = band["median_band"]
        ok = ok and lo <= med <= hi and abs(med - mean) <= band["median_delta"]
    summary = (
        f"    {band['kind']} 带 {band['min_mean']:.0f}–{band['max_mean']:.0f}、单轮 ≤{band['max_single']}："
        f"均值 {mean:.2f} 中位 {med} 最高 {max(ds)} → {'通过' if ok else '不通过'}"
    )
    return ("pass" if ok else "fail"), "\n".join(lines + [summary])


def parse_floors(text):
    out = []
    for part in text.split(","):
        part = part.strip()
        if not part:
            continue
        if "-" in part:
            a, b = part.split("-", 1)
            out.extend(range(int(a), int(b) + 1))
        else:
            out.append(int(part))
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--n", type=int, default=3, help="每层取最近 n 轮")
    ap.add_argument("--floor", type=int, help="只验一层")
    ap.add_argument("--floors", default="321-330", help="层范围，如 321-330")
    ap.add_argument("--max-phase1", type=int, default=3)
    ap.add_argument("--print-bands", action="store_true", help="只打印各层带配置")
    args = ap.parse_args()

    floors = [args.floor] if args.floor else parse_floors(args.floors)
    if args.print_bands:
        for f in floors:
            b = band_for(f)
            print(f"F{f}: {b['kind']} 均值 {b['min_mean']:.0f}–{b['max_mean']:.0f}、单轮 ≤{b['max_single']}")
        return 0

    rows = load_rows()
    results = {}
    for f in floors:
        verdict, detail = check_floor(rows, f, args.n, args.max_phase1)
        results[f] = verdict
        print(f"F{f}")
        print(detail)
    passes = [f for f, v in results.items() if v == "pass"]
    fails = [f for f, v in results.items() if v == "fail"]
    shorts = [f for f, v in results.items() if v == "short"]
    print(f"\n结论：通过 {len(passes)} 层、不通过 {len(fails)} 层、样本不足 {len(shorts)} 层")
    if shorts:
        return 2
    return 0 if not fails else 1


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except BrokenPipeError:
        # 管道被 head 之类截断时不当作失败退出
        raise SystemExit(0)
