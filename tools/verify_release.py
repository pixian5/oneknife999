#!/usr/bin/env python3
"""0.10.33 发布门禁：读取固定口径 P95 报告并校验 2500ms / 3 次波动 <=8%。

只校验已有报告，不重新跑测量；测量由 tools/p95_release_gate.py 负责。
这样 verify-release 不会因为自己重新构建/跑测试污染“空载窗口”。

用法：
    python3 tools/verify_release.py
    python3 tools/verify_release.py --p95-report dist/measure/.../p95-release-gate.json
"""
from __future__ import annotations

import argparse
import json
import statistics
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
P95_GATE_MS = 2500
P95_RECORD_MS = 2250
STABILITY_PCT = 8.0


def latest_report() -> Path | None:
    base = ROOT / "dist" / "measure"
    if not base.is_dir():
        return None
    reports = sorted(base.glob("*/p95-release-gate.json"), key=lambda p: p.stat().st_mtime, reverse=True)
    return reports[0] if reports else None


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--p95-report", default=None)
    args = ap.parse_args()
    report_path = Path(args.p95_report) if args.p95_report else latest_report()
    if not report_path or not report_path.is_file():
        raise SystemExit("找不到 p95-release-gate.json；先跑 tools/p95_release_gate.py")
    data = json.loads(report_path.read_text(encoding="utf-8"))
    spec = data.get("spec") or {}
    summary = data.get("summary") or {}
    errors = []

    if spec.get("p95_gate_ms") != P95_GATE_MS:
        errors.append(f"报告门槛 {spec.get('p95_gate_ms')} != {P95_GATE_MS}")
    if spec.get("p95_record_ms") != P95_RECORD_MS:
        errors.append(f"报告记录线 {spec.get('p95_record_ms')} != {P95_RECORD_MS}")
    if spec.get("rounds_per_run") != 16:
        errors.append(f"每次轮数 {spec.get('rounds_per_run')} != 16")
    if spec.get("runs") != 3:
        errors.append(f"运行次数 {spec.get('runs')} != 3")
    if spec.get("http_mode") != "h1":
        errors.append(f"协议 {spec.get('http_mode')} != h1")

    runs = data.get("runs") or []
    p95s = []
    for index, run in enumerate(runs, 1):
        rs = run.get("summary") or {}
        if len(run.get("rounds") or []) != 16:
            errors.append(f"run{index} 不足 16 轮")
        value = rs.get("page_p95")
        p95s.append(value)
        if value is None or value > P95_GATE_MS:
            errors.append(f"run{index} P95={value} > {P95_GATE_MS}ms")
        if rs.get("protocols") and rs["protocols"] != ["http/1.1"]:
            errors.append(f"run{index} 协议不是 http/1.1：{rs['protocols']}")
    if len(runs) != 3:
        errors.append(f"实际运行 {len(runs)} 次，应为 3")

    if len(p95s) == 3 and all(isinstance(x, (int, float)) for x in p95s):
        median = statistics.median(p95s)
        spread = round((max(p95s) - min(p95s)) / median * 100, 1) if median else None
        if spread is None or spread > STABILITY_PCT:
            errors.append(f"3 次 P95 波动 {spread}% > {STABILITY_PCT}%")
        if summary.get("spread_pct") != spread:
            errors.append(f"报告波动 {summary.get('spread_pct')} != 重算 {spread}")
    else:
        spread = None
        errors.append("P95 数量不足，无法计算波动")

    if not summary.get("idle_ok"):
        errors.append("空载条件未成立（预检或逐轮 load1 中位 >1.0）")
    if summary.get("all_runs_pass") is not True:
        errors.append("报告 all_runs_pass 不是 true")

    print(f"[release] 报告 {report_path}")
    print(f"[release] P95={p95s}ms，波动={spread}%，门槛={P95_GATE_MS}ms，记录线={P95_RECORD_MS}ms")
    print(f"[release] 2250ms 只记录：{summary.get('record_2250_all')}")
    if errors:
        print("[release] 失败：")
        for error in errors:
            print(f"  - {error}")
        raise SystemExit(1)
    print("[release] PASS：P95 门槛、3 次波动与空载条件均满足")
    print("[release] SUMMARY " + json.dumps({"p95s": p95s, "spread_pct": spread, "gate_ms": P95_GATE_MS}, ensure_ascii=False))


if __name__ == "__main__":
    main()
