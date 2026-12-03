#!/usr/bin/env python3
"""0.10.43 首屏 CI 门：median(5 轮) <=1000ms，带 host load1 环境闸。

规则（用户 0.10.43 指定）：
- 每轮独立 Chrome、独立 profile、4G、H1；
- 每轮记录 host load1（起跑值 / 轮内中位 / 峰值）；
- 起跑 load1 > 1.5 或轮内中位 > 1.5 的轮次标 invalid，不进 median；
- 每个样本位最多重跑 3 次；拿不到 5 个有效样本就退出 2（环境无效），不硬刷；
- 5 个有效样本 median <=1000ms 才算 pass；
- 输出每个样本的 render.js 请求次数：1=预取命中，2=预取未命中。

用法：
    python3 tools/boot_ci_gate.py --url 'http://127.0.0.1:4174/?e2e=1'
    python3 tools/boot_ci_gate.py --url 'http://127.0.0.1:4174/?e2e=1&bootDelay=200' --expect-fail
"""
from __future__ import annotations

import argparse
import json
import statistics
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import measure_weak_network as mw  # noqa: E402
from measure_common import write_measurement  # noqa: E402
from p95_release_gate import HostSampler  # noqa: E402


def measure_once(port: int, url: str) -> dict:
    sampler = HostSampler()
    sampler.start()
    result = mw.run_once(port, f"/tmp/oneknife-boot-ci-{port}", url, "4g", False, force_http1=True)
    host = sampler.stop()
    diag = result.get("network_diag", {})
    return {
        "page_controllable_ms": result.get("page_controllable_ms"),
        "controllable_ms": result.get("controllable_ms"),
        "click_gap_ms": result.get("click_gap_ms"),
        "protocols": [x.get("protocol") for x in result.get("menu_js_detail", [])],
        "render_request_count": diag.get("render_request_count"),
        "render_requests": diag.get("render_requests", []),
        **host,
    }


def classify(row: dict, limit: float) -> tuple[bool, str | None]:
    start = row.get("load1_start")
    median = row.get("load1_avg")
    if start is not None and start > limit:
        return False, f"load1_start={start}>{limit}"
    if median is not None and median > limit:
        return False, f"load1_median={median}>{limit}"
    if not isinstance(row.get("page_controllable_ms"), (int, float)):
        return False, "missing_page_controllable"
    return True, None


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="http://127.0.0.1:4174/?e2e=1")
    ap.add_argument("--rounds", type=int, default=5)
    ap.add_argument("--gate", type=float, default=1000.0)
    ap.add_argument("--invalid-load1", type=float, default=1.5)
    ap.add_argument("--max-attempts", type=int, default=3, help="每个样本位最多尝试次数（含首次）")
    ap.add_argument("--port", type=int, default=9700)
    ap.add_argument("--out", default=None)
    ap.add_argument("--expect-fail", action="store_true", help="负例模式：门禁必须失败，否则退出 1")
    args = ap.parse_args()

    if args.rounds < 1 or args.max_attempts < 1:
        raise SystemExit("--rounds / --max-attempts 必须 >=1")

    rows: list[dict] = []
    invalid: list[dict] = []
    started = time.monotonic()
    for slot in range(args.rounds):
        last = None
        for attempt in range(args.max_attempts):
            port = args.port + slot * 10 + attempt
            try:
                row = measure_once(port, args.url)
            except Exception as error:  # noqa: BLE001
                row = {"page_controllable_ms": None, "error": str(error), "load1_start": None, "load1_avg": None}
            row.update({"slot": slot + 1, "attempt": attempt + 1})
            last = row
            ok, reason = classify(row, args.invalid_load1)
            if ok:
                rows.append(row)
                print(
                    f"[boot-ci] 样本 {slot + 1}/{args.rounds} 第 {attempt + 1} 次有效："
                    f"{row['page_controllable_ms']}ms load1={row.get('load1_avg')} "
                    f"render_req={row.get('render_request_count')}",
                    flush=True,
                )
                break
            row["invalid_reason"] = reason
            invalid.append(row)
            print(f"[boot-ci] 样本 {slot + 1} 第 {attempt + 1} 次无效：{reason}", flush=True)
        else:
            # 3 次都无效：保留最后一次用于证据，但不计入中位数。
            if last:
                rows.append({**last, "valid": False})
            print(f"[boot-ci] 样本 {slot + 1} 连续 {args.max_attempts} 次无效，记环境无效", flush=True)

    valid_values = [r["page_controllable_ms"] for r in rows if r.get("valid") is not False and isinstance(r.get("page_controllable_ms"), (int, float))]
    median_ms = round(statistics.median(valid_values)) if valid_values else None
    render_counts = [r.get("render_request_count") for r in rows if isinstance(r.get("render_request_count"), int)]
    hits = sum(1 for n in render_counts if n == 1)
    misses = sum(1 for n in render_counts if n and n > 1)
    enough = len(valid_values) == args.rounds
    gate_ok = bool(enough and median_ms is not None and median_ms <= args.gate)
    # 负例模式：只有“样本充足且门禁被触发”才算负例通过；
    # 样本不足是环境无效，不能当成负例成功。
    passed = gate_ok if not args.expect_fail else bool(enough and not gate_ok)

    payload = {
        "url": args.url,
        "spec": {
            "rounds": args.rounds,
            "gate_ms": args.gate,
            "invalid_load1": args.invalid_load1,
            "max_attempts": args.max_attempts,
            "expect_fail": args.expect_fail,
            "network": "4g",
            "http_mode": "h1",
        },
        "valid_samples": valid_values,
        "valid_count": len(valid_values),
        "median_ms": median_ms,
        "enough_samples": enough,
        "invalid_count": len(invalid),
        "invalid_samples": invalid,
        "render_prefetch": {"hit": hits, "miss": misses, "counts": render_counts},
        "rows": rows,
        "duration_s": round(time.monotonic() - started, 1),
        "pass": passed,
    }
    report = write_measurement(
        "boot-ci-gate" + ("-negative" if args.expect_fail else ""),
        payload,
        out=args.out,
        extra_meta={"rounds": args.rounds, "gate_ms": args.gate, "invalid_load1": args.invalid_load1},
    )
    print(f"[boot-ci] 报告 {report}", flush=True)
    print("[boot-ci] SUMMARY " + json.dumps({k: payload[k] for k in ("valid_samples", "valid_count", "median_ms", "invalid_count", "render_prefetch", "pass")}, ensure_ascii=False), flush=True)

    if args.expect_fail:
        if not enough:
            print("[boot-ci] 环境无效：负例有效样本不足，不能判定门禁可信。", flush=True)
            raise SystemExit(2)
        if gate_ok:
            print("[boot-ci] 负例失败：人为 +200ms 后仍然过门，门禁不可信。", flush=True)
            raise SystemExit(1)
        print("[boot-ci] 负例通过：人为 +200ms 被门禁拦下。", flush=True)
        return
    if not enough:
        print("[boot-ci] 环境无效：有效样本不足 5 个，拒绝宣布达标。", flush=True)
        raise SystemExit(2)
    if not passed:
        print(f"[boot-ci] 失败：median={median_ms}ms > {args.gate}ms。", flush=True)
        raise SystemExit(1)
    print(f"[boot-ci] 通过：median={median_ms}ms <= {args.gate}ms。", flush=True)


if __name__ == "__main__":
    main()
