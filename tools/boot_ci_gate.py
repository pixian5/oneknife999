#!/usr/bin/env python3
"""0.10.44 首屏 CI 门：3 组 × 5 个有效样本，组中位再取中位 <=1000ms。

规则（用户 0.10.44 指定）：
- 每组 5 轮，每轮独立 Chrome、独立 profile、4G、H1；
- 每轮记录 host load1（起跑值 / 轮内中位 / 峰值）；
- 起跑 load1 > 1.5 或轮内中位 > 1.5 的轮次标 invalid，不进组中位；
- 每组必须拿满 5 个有效样本才算有效组；每个样本位最多重跑 3 次；
- 有效组数 >=3 是硬门槛，防单组抽签；组中位再取中位 <=1000ms 才算 pass；
- 负例仍要求有效组充足且门禁非 0，避免“样本不足”被当成负例成功；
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
from p95_release_gate import HostSampler, wait_load_below  # noqa: E402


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
    ap.add_argument("--groups", type=int, default=3, help="有效组数硬门槛；每组 --rounds 个有效样本")
    ap.add_argument("--rounds", type=int, default=5, help="每组有效样本数")
    ap.add_argument("--gate", type=float, default=1000.0)
    ap.add_argument("--invalid-load1", type=float, default=1.5)
    ap.add_argument("--idle-load1", type=float, default=0.15, help="每组/负例每样本起跑前的 load1 上限，确保 1 分钟均值不会在组内爬升超线")
    ap.add_argument("--max-attempts", type=int, default=3, help="每个样本位最多尝试次数（含首次）")
    ap.add_argument("--max-groups", type=int, default=6, help="最多尝试组数；无效组不计入 3 组硬门槛，继续补组")
    ap.add_argument("--port", type=int, default=9700)
    ap.add_argument("--out", default=None)
    ap.add_argument("--expect-fail", action="store_true", help="负例模式：门禁必须失败，否则退出 1")
    args = ap.parse_args()

    if args.groups < 1 or args.rounds < 1 or args.max_attempts < 1:
        raise SystemExit("--groups / --rounds / --max-attempts 必须 >=1")

    rows: list[dict] = []
    invalid: list[dict] = []
    groups: list[dict] = []
    started = time.monotonic()
    group = 0
    # 0.10.44 CI 修复：无效组不占 3 组名额，继续补组，避免单组被 runner 噪声打断就整轮失败。
    while sum(1 for g in groups if g["valid"]) < args.groups and group < args.max_groups:
        group += 1
        group_rows: list[dict] = []
        group_invalid: list[dict] = []
        # 0.10.44 CI 修复：上一组 Chrome 退出后 load1 仍有一分钟均值残留，
        # 组间不等会把第 3 组起跑值抬到 1.7+，误判成环境无效。这里等回落再起跑。
        if group > 1:
            print(f"[boot-ci] 组 {group} 起跑前等待 load1<={args.invalid_load1}", flush=True)
            cooldown = wait_load_below(args.idle_load1, timeout=300, stable_seconds=10)
            print(f"[boot-ci] 组 {group} 冷却：{json.dumps({k: v for k, v in cooldown.items() if k != 'samples'}, ensure_ascii=False)}", flush=True)
        for slot in range(args.rounds):
            # 0.10.44 CI 修复：负例 3 个样本连续跑时，上一只 Chrome 的 load1 会抬到 1.9+，
            # 后两个样本被误判环境无效。负例样本间也等回落，正例不变。
            if args.expect_fail and slot > 0:
                print(f"[boot-ci] 负例样本 {slot + 1} 起跑前等待 load1<={args.invalid_load1}", flush=True)
                cooldown = wait_load_below(args.idle_load1, timeout=300, stable_seconds=10)
                print(f"[boot-ci] 负例样本 {slot + 1} 冷却：{json.dumps({k: v for k, v in cooldown.items() if k != 'samples'}, ensure_ascii=False)}", flush=True)
            last = None
            for attempt in range(args.max_attempts):
                port = args.port + (group - 1) * 100 + slot * 10 + attempt
                try:
                    row = measure_once(port, args.url)
                except Exception as error:  # noqa: BLE001
                    row = {"page_controllable_ms": None, "error": str(error), "load1_start": None, "load1_avg": None}
                row.update({"group": group, "slot": slot + 1, "attempt": attempt + 1})
                last = row
                ok, reason = classify(row, args.invalid_load1)
                if ok:
                    rows.append(row)
                    group_rows.append(row)
                    print(
                        f"[boot-ci] 组 {group}/{args.max_groups} 样本 {slot + 1}/{args.rounds} 第 {attempt + 1} 次有效："
                        f"{row['page_controllable_ms']}ms load1={row.get('load1_avg')} "
                        f"render_req={row.get('render_request_count')}",
                        flush=True,
                    )
                    break
                row["invalid_reason"] = reason
                invalid.append(row)
                group_invalid.append(row)
                detail = f"{reason} error={row.get('error')}" if row.get("error") else reason
                print(f"[boot-ci] 组 {group} 样本 {slot + 1} 第 {attempt + 1} 次无效：{detail}", flush=True)
            else:
                # 3 次都无效：保留最后一次用于证据，但不计入中位数。
                if last:
                    rows.append({**last, "valid": False})
                    group_rows.append({**last, "valid": False})
                print(f"[boot-ci] 组 {group} 样本 {slot + 1} 连续 {args.max_attempts} 次无效，记环境无效", flush=True)
        values = [
            r["page_controllable_ms"]
            for r in group_rows
            if r.get("valid") is not False and isinstance(r.get("page_controllable_ms"), (int, float))
        ]
        group_median = round(statistics.median(values)) if values else None
        group_valid = len(values) == args.rounds
        groups.append({
            "group": group,
            "valid": group_valid,
            "valid_count": len(values),
            "median_ms": group_median,
            "load1_medians": [r.get("load1_avg") for r in group_rows if r.get("load1_avg") is not None],
            "invalid_count": len(group_invalid)
        })
        print(
            f"[boot-ci] 组 {group} 汇总：{'有效' if group_valid else '无效'} "
            f"median={group_median} 有效样本={len(values)}/{args.rounds}",
            flush=True
        )

    valid_values = [r["page_controllable_ms"] for r in rows if r.get("valid") is not False and isinstance(r.get("page_controllable_ms"), (int, float))]
    valid_groups = [g for g in groups if g["valid"]]
    group_medians = [g["median_ms"] for g in valid_groups]
    median_ms = round(statistics.median(group_medians)) if group_medians else None
    render_counts = [r.get("render_request_count") for r in rows if isinstance(r.get("render_request_count"), int)]
    hits = sum(1 for n in render_counts if n == 1)
    misses = sum(1 for n in render_counts if n and n > 1)
    enough = len(valid_groups) >= args.groups
    gate_ok = bool(enough and median_ms is not None and median_ms <= args.gate)
    # 负例模式：只有“样本充足且门禁被触发”才算负例通过；
    # 样本不足是环境无效，不能当成负例成功。
    passed = gate_ok if not args.expect_fail else bool(enough and not gate_ok)

    payload = {
        "url": args.url,
        "spec": {
            "groups": args.groups,
            "rounds_per_group": args.rounds,
            "gate_ms": args.gate,
            "invalid_load1": args.invalid_load1,
            "max_attempts": args.max_attempts,
            "expect_fail": args.expect_fail,
            "network": "4g",
            "http_mode": "h1",
        },
        "groups": groups,
        "valid_samples": valid_values,
        "valid_count": len(valid_values),
        "valid_group_count": len(valid_groups),
        "group_medians": group_medians,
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
        extra_meta={"groups": args.groups, "rounds_per_group": args.rounds, "gate_ms": args.gate, "invalid_load1": args.invalid_load1},
    )
    print(f"[boot-ci] 报告 {report}", flush=True)
    print("[boot-ci] SUMMARY " + json.dumps({k: payload[k] for k in ("valid_group_count", "group_medians", "valid_count", "median_ms", "invalid_count", "render_prefetch", "pass")}, ensure_ascii=False), flush=True)

    if args.expect_fail:
        if not enough:
            print("[boot-ci] 环境无效：负例有效组不足，不能判定门禁可信。", flush=True)
            raise SystemExit(2)
        if gate_ok:
            print("[boot-ci] 负例失败：人为 +200ms 后仍然过门，门禁不可信。", flush=True)
            raise SystemExit(1)
        print("[boot-ci] 负例通过：人为 +200ms 被门禁拦下。", flush=True)
        return
    if not enough:
        print(f"[boot-ci] 环境无效：有效组 {len(valid_groups)}/{args.groups}，拒绝宣布达标。", flush=True)
        raise SystemExit(2)
    if not passed:
        print(f"[boot-ci] 失败：组中位={median_ms}ms > {args.gate}ms。", flush=True)
        raise SystemExit(1)
    print(f"[boot-ci] 通过：{len(valid_groups)} 组有效，组中位={median_ms}ms <= {args.gate}ms。", flush=True)


if __name__ == "__main__":
    main()
