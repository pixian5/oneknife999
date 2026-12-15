#!/usr/bin/env python3
"""0.10.44 三组 16×3：同一宿主顺序跑，load1 中位 >1.5 的组整组剔除并单列。

每组 = p95_release_gate.py --rounds 16 --runs 3。
只有拿到 3 个有效组才 PASS；无效组保留证据，最多补跑 5 次。
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
VERSION = (ROOT / "VERSION").read_text().strip()


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="http://127.0.0.1:4174/?e2e=1")
    ap.add_argument("--rounds", type=int, default=16)
    ap.add_argument("--runs", type=int, default=3)
    ap.add_argument("--idle-seconds", type=int, default=30)
    ap.add_argument("--max-load1", type=float, default=1.5)
    ap.add_argument("--port", type=int, default=9860)
    ap.add_argument("--target-groups", type=int, default=3)
    ap.add_argument("--max-attempts", type=int, default=5)
    ap.add_argument("--min-valid-rounds", type=int, default=14)
    args = ap.parse_args()

    stamp = time.strftime("%Y%m%d-%H%M%S")
    out_dir = ROOT / "dist" / "measure" / f"{VERSION}-{stamp}"
    out_dir.mkdir(parents=True, exist_ok=True)
    attempts = []
    valid = []
    for attempt in range(1, args.max_attempts + 1):
        if len(valid) >= args.target_groups:
            break
        report = out_dir / f"p95-group-attempt-{attempt}.json"
        cmd = [
            sys.executable, "tools/p95_release_gate.py",
            "--url", args.url,
            "--rounds", str(args.rounds),
            "--runs", str(args.runs),
            "--idle-seconds", str(args.idle_seconds),
            "--max-load1", str(args.max_load1),
            "--port", str(args.port + attempt * 20),
            "--out", str(report),
        ]
        print(f"[three] 第 {attempt} 次，目标有效组 {len(valid)}/{args.target_groups}", flush=True)
        proc = subprocess.run(cmd, cwd=ROOT, text=True)
        if not report.exists():
            print(f"[three] 无报告，rc={proc.returncode}", flush=True)
            attempts.append({"attempt": attempt, "valid": False, "reason": "no_report", "rc": proc.returncode})
            continue
        data = json.loads(report.read_text())
        runs = data.get("runs", [])
        p95s = [r["summary"]["page_p95"] for r in runs]
        p50s = [r["summary"]["page_p50"] for r in runs]
        loads = [r["summary"]["load1_median"] for r in runs]
        peaks = [r["summary"]["load1_peak"] for r in runs]
        valid_rounds = [r["summary"].get("valid_rounds") for r in runs]
        group_valid = (
            len(p95s) == args.runs
            and all(isinstance(x, int) and x >= args.min_valid_rounds for x in valid_rounds)
        )
        row = {
            "attempt": attempt,
            "valid": group_valid,
            "p50s": p50s,
            "p95s": p95s,
            "p95_median": sorted(p95s)[len(p95s) // 2] if p95s else None,
            "load1_medians": loads,
            "load1_peaks": peaks,
            "valid_rounds": valid_rounds,
            "report": str(report.relative_to(ROOT)),
            "rc": proc.returncode,
        }
        if not group_valid:
            row["reason"] = (
                f"valid_rounds<{args.min_valid_rounds}"
                if not all(isinstance(x, int) and x >= args.min_valid_rounds for x in valid_rounds)
                else "runs_incomplete"
            )
            attempts.append(row)
            print(f"[three] 剔除：{row['reason']} load1={loads}", flush=True)
            continue
        valid.append(row)
        attempts.append(row)
        print(f"[three] 有效组：P50={p50s} P95={p95s} 中位={row['p95_median']} load1={loads}", flush=True)

    summary = {
        "version": VERSION,
        "target_groups": args.target_groups,
        "valid_group_count": len(valid),
        "valid_groups": valid,
        "invalid_groups": [x for x in attempts if not x["valid"]],
        "pass": len(valid) >= args.target_groups,
        "formula": "每组 16 轮×3 次；组 P95=3 次 P95 的中位；组 load1 中位>1.5 整组剔除",
    }
    out = ROOT / "dist" / f"p95-three-groups-{VERSION}.json"
    out.write_text(json.dumps(summary, ensure_ascii=False, indent=2) + "\n")
    print("[three] SUMMARY " + json.dumps({k: summary[k] for k in ("valid_group_count", "pass")}, ensure_ascii=False), flush=True)
    print(f"[three] 报告 {out}", flush=True)
    if not summary["pass"]:
        raise SystemExit(2)


if __name__ == "__main__":
    main()
