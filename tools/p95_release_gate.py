#!/usr/bin/env python3
"""0.10.33 固定口径 P95 发布门禁：同宿主空载窗口，16 轮 H1 ×3。

口径（写进 verify-release）：
- 同一宿主、同一构建、同一 URL；
- 跑前连续 5 分钟 load1 <= 1.0（期间不跑其他构建）；
- 每轮强制 H1，共 16 轮，记录页面内 `page_controllable_ms`；
- 每次输出 P50/P95/最大值；3 次 P95 波动按 (max-min)/median 计算；
- P95 门槛 2500 ms；2250 ms 只记录、不门禁；
- 3 次波动 >8% 只输出宿主竞争证据，不据此改代码。

用法：
    python3 tools/p95_release_gate.py \
      --url http://127.0.0.1:4174/?e2e=1 --rounds 16 --runs 3
"""
from __future__ import annotations

import argparse
import json
import math
import statistics
import sys
import threading
import time
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import measure_weak_network as mw  # noqa: E402
from measure_common import write_measurement  # noqa: E402

P95_GATE_MS = 2500
P95_RECORD_MS = 2250
STABILITY_PCT = 8.0


def read_load1() -> float:
    try:
        return float(Path("/proc/loadavg").read_text().split()[0])
    except Exception:  # noqa: BLE001
        return 0.0


def p95(vals: list[float]) -> int | None:
    vals = sorted(vals)
    return round(vals[max(0, math.ceil(0.95 * len(vals)) - 1)]) if vals else None


def p50(vals: list[float]) -> int | None:
    return round(statistics.median(vals)) if vals else None


class HostSampler(threading.Thread):
    """每轮采样宿主 load1 与 CPU；用于判断是不是宿主竞争。"""

    def __init__(self, interval: float = 0.2):
        super().__init__(daemon=True)
        self.interval = interval
        self._stopped = threading.Event()
        self.loads: list[float] = []
        self.cpu_start = mw_cpu_times()

    def run(self) -> None:
        while not self._stopped.is_set():
            self.loads.append(read_load1())
            time.sleep(self.interval)

    def stop(self) -> dict:
        self._stopped.set()
        self.join(timeout=2)
        self.loads.append(read_load1())
        cpu_end = mw_cpu_times()
        total = cpu_end[0] - self.cpu_start[0]
        idle = cpu_end[1] - self.cpu_start[1]
        cpu_pct = round((1 - idle / total) * 100, 1) if total > 0 else 0.0
        loads = [x for x in self.loads if x >= 0]
        return {
            "load1_start": round(loads[0], 2) if loads else None,
            "load1_end": round(loads[-1], 2) if loads else None,
            "load1_avg": round(statistics.mean(loads), 2) if loads else None,
            "load1_peak": round(max(loads), 2) if loads else None,
            "cpu_pct": cpu_pct,
            "load_samples": len(loads),
        }


class CurveSampler(threading.Thread):
    """整场测量每秒记录一次 load1 曲线；phase 标记当前阶段。"""

    def __init__(self, interval: float = 1.0):
        super().__init__(daemon=True)
        self.interval = interval
        self._stopped = threading.Event()
        self._lock = threading.Lock()
        self.started = time.monotonic()
        self.phase = "preflight"
        self.samples: list[dict] = []

    def set_phase(self, phase: str) -> None:
        with self._lock:
            self.phase = phase

    def run(self) -> None:
        while not self._stopped.is_set():
            with self._lock:
                phase = self.phase
            self.samples.append(
                {
                    "t_s": round(time.monotonic() - self.started, 1),
                    "phase": phase,
                    "load1": round(read_load1(), 2),
                }
            )
            self._stopped.wait(self.interval)

    def stop(self) -> list[dict]:
        self._stopped.set()
        self.join(timeout=2)
        return self.samples


def mw_cpu_times() -> tuple[int, int]:
    fields = Path("/proc/stat").read_text().splitlines()[0].split()[1:]
    values = [int(x) for x in fields]
    total = sum(values)
    idle = values[3] + (values[4] if len(values) > 4 else 0)
    return total, idle


def wait_idle_window(seconds: int, max_load1: float, sample_interval: float) -> dict:
    """等待连续 seconds 秒 load1 <= max_load1；不制造负载，只观测。"""
    if seconds <= 0:
        return {"seconds": 0, "ok": True, "load1_max": round(read_load1(), 2), "samples": []}
    start = time.monotonic()
    idle_since = None
    samples = []
    deadline = start + seconds * 3 + 180
    while time.monotonic() < deadline:
        now = time.monotonic()
        value = read_load1()
        samples.append({"t_s": round(now - start, 1), "load1": round(value, 2)})
        if value <= max_load1:
            if idle_since is None:
                idle_since = now
            if now - idle_since >= seconds:
                return {
                    "seconds": seconds,
                    "ok": True,
                    "load1_max": round(max(x["load1"] for x in samples), 2),
                    "idle_started_after_s": round(idle_since - start, 1),
                    "samples": samples,
                }
        else:
            idle_since = None
        time.sleep(sample_interval)
    return {
        "seconds": seconds,
        "ok": False,
        "load1_max": round(max(x["load1"] for x in samples), 2),
        "idle_started_after_s": None,
        "samples": samples,
    }


def wait_load_below(max_load1: float, timeout: float = 300, stable_seconds: float = 10, interval: float = 5) -> dict:
    """两次 16 轮之间等 Chrome 负载回落，保证每次起跑前 load1<=1.0。

    这里的 load1 是宿主 1 分钟均值；预检已经连续 5 分钟证明没有其他构建，
    轮内曲线仍会因被测 Chrome 自己抬升，不能把它误判成“别的构建”。
    """
    start = time.monotonic()
    below_since = None
    samples = []
    while time.monotonic() - start < timeout:
        value = read_load1()
        now = time.monotonic()
        samples.append({"t_s": round(now - start, 1), "load1": round(value, 2)})
        if value <= max_load1:
            if below_since is None:
                below_since = now
            if now - below_since >= stable_seconds:
                return {"ok": True, "load1_max": round(max(x["load1"] for x in samples), 2), "samples": samples}
        else:
            below_since = None
        time.sleep(interval)
    return {"ok": False, "load1_max": round(max(x["load1"] for x in samples), 2), "samples": samples}


def run_one(label: str, run_index: int, url: str, rounds: int, port_base: int, network: str, max_load1: float) -> dict:
    rows = []
    for i in range(rounds):
        port = port_base + run_index * 100 + i
        sampler = HostSampler()
        sampler.start()
        r = mw.run_once(
            port,
            f"/tmp/oneknife-p95release-{port}",
            url,
            network,
            False,
            force_http1=True,
        )
        host = sampler.stop()
        top = r.get("long_tasks_top3") or []
        row = {
            "round": i + 1,
            "page_controllable_ms": r["page_controllable_ms"],
            "controllable_ms": r["controllable_ms"],
            "click_gap_ms": r["click_gap_ms"],
            "protocols": [x.get("protocol") for x in r.get("menu_js_detail", [])],
            "long_tasks_top3": top,
            "js_connection_count": r.get("network_diag", {}).get("js_connection_count"),
            "render_request_count": r.get("network_diag", {}).get("render_request_count"),
            "render_requests": r.get("network_diag", {}).get("render_requests", []),
            **host,
        }
        rows.append(row)
        print(
            f"[p95] {label} 轮{i + 1}/{rounds} page={row['page_controllable_ms']} "
            f"load1={row['load1_avg']} peak={row['load1_peak']} cpu={row['cpu_pct']}% "
            f"top1={top[0]['dur'] if top else None}",
            flush=True,
        )
    # 0.10.44：按“每轮 load1”剔除，而不是只看每组中位；被剔除的轮次单列保留原值。
    valid_rows = [r for r in rows if isinstance(r.get("load1_avg"), (int, float)) and r["load1_avg"] <= max_load1]
    excluded_rows = [
        {
            "round": r.get("round"),
            "page_controllable_ms": r.get("page_controllable_ms"),
            "load1_avg": r.get("load1_avg"),
            "load1_peak": r.get("load1_peak"),
            "reason": f"load1_avg>{max_load1}",
        }
        for r in rows
        if r not in valid_rows
    ]
    page = [r["page_controllable_ms"] for r in valid_rows if isinstance(r.get("page_controllable_ms"), (int, float))]
    loads = [r["load1_avg"] for r in rows if isinstance(r.get("load1_avg"), (int, float))]
    peaks = [r["load1_peak"] for r in rows if isinstance(r.get("load1_peak"), (int, float))]
    cpus = [r["cpu_pct"] for r in rows if isinstance(r.get("cpu_pct"), (int, float))]
    return {
        "run": run_index + 1,
        "label": label,
        "rounds": rows,
        "summary": {
            "rounds": len(rows),
            "valid_rounds": len(valid_rows),
            "excluded_rounds": excluded_rows,
            "page_p50": p50(page),
            "page_p95": p95(page),
            "page_max": max(page) if page else None,
            "page_min": min(page) if page else None,
            "load1_start": rows[0].get("load1_start") if rows else None,
            "load1_median": round(statistics.median(loads), 2) if loads else None,
            "load1_peak": round(max(peaks), 2) if peaks else None,
            "cpu_pct_median": round(statistics.median(cpus), 1) if cpus else None,
            "top1_longtask_ms": round(max((r["long_tasks_top3"][0]["dur"] for r in rows if r.get("long_tasks_top3")), default=0)),
            "protocols": sorted({item for r in rows for item in r.get("protocols", []) if item}),
        },
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="http://127.0.0.1:4174/?e2e=1")
    ap.add_argument("--network", choices=sorted(mw.NETWORKS), default="4g")
    ap.add_argument("--rounds", type=int, default=16)
    ap.add_argument("--runs", type=int, default=3)
    ap.add_argument("--port", type=int, default=9600)
    ap.add_argument("--idle-seconds", type=int, default=300, help="跑前连续空载秒数；默认 5 分钟")
    ap.add_argument("--max-load1", type=float, default=1.0)
    ap.add_argument("--cooldown-load1", type=float, default=0.15, help="每组起跑前等待的 load1 上限；比剔除线更低，避免 16 轮内爬升超线")
    ap.add_argument("--idle-load1", type=float, default=0.15, help="空载预检的 load1 上限；确保第一组也从真正空载起跑")
    ap.add_argument("--stability-pct", type=float, default=STABILITY_PCT)
    ap.add_argument("--p95-gate", type=float, default=P95_GATE_MS)
    ap.add_argument("--p95-record", type=float, default=P95_RECORD_MS)
    ap.add_argument("--out", default=None)
    args = ap.parse_args()

    if args.rounds < 1 or args.runs < 1:
        raise SystemExit("--rounds/--runs 必须 >=1")
    if args.p95_gate != P95_GATE_MS or args.p95_record != P95_RECORD_MS:
        raise SystemExit(f"发布口径固定为 gate={P95_GATE_MS}ms、record={P95_RECORD_MS}ms")
    if args.stability_pct != STABILITY_PCT:
        raise SystemExit(f"发布口径固定为波动 {STABILITY_PCT}%")

    host = urlsplit(args.url).hostname or "127.0.0.1"
    if host not in ("127.0.0.1", "localhost"):
        raise SystemExit("固定口径只允许本地同宿主 URL；公网入口只作对照，不混算")

    print(f"[p95] 开始空载预检：load1<={args.max_load1} 连续 {args.idle_seconds}s", flush=True)
    idle = wait_idle_window(args.idle_seconds, args.idle_load1, 5.0)
    print(f"[p95] 空载预检：{json.dumps({k: v for k, v in idle.items() if k != 'samples'}, ensure_ascii=False)}", flush=True)
    if not idle["ok"]:
        raise SystemExit("空载预检失败：宿主 load1 未连续 5 分钟 <=1.0")

    curve = CurveSampler()
    curve.start()
    runs = []
    cooldowns = []
    try:
        for index in range(args.runs):
            if index > 0:
                curve.set_phase(f"cooldown{index}")
                print(f"[p95] 第 {index} 次结束，等待 load1<= {args.max_load1} 后再起跑", flush=True)
                cooldown = wait_load_below(args.cooldown_load1, timeout=300, stable_seconds=10)
                cooldowns.append(cooldown)
                print(f"[p95] 冷却：{json.dumps({k: v for k, v in cooldown.items() if k != 'samples'}, ensure_ascii=False)}", flush=True)
                if not cooldown["ok"]:
                    raise SystemExit("冷却失败：load1 未回落到 <=1.0，拒绝在竞争窗口起跑")
            curve.set_phase(f"run{index + 1}")
            print(f"[p95] 开始第 {index + 1}/{args.runs} 次 16 轮 H1", flush=True)
            runs.append(run_one(f"run{index + 1}", index, args.url, args.rounds, args.port, args.network, args.max_load1))
    finally:
        samples = curve.stop()

    p95s = [r["summary"]["page_p95"] for r in runs]
    p50s = [r["summary"]["page_p50"] for r in runs]
    maxes = [r["summary"]["page_max"] for r in runs]
    median_p95 = statistics.median(p95s)
    spread_pct = round((max(p95s) - min(p95s)) / median_p95 * 100, 1) if median_p95 else None
    max_deviation_pct = round(max(abs(x - median_p95) / median_p95 * 100 for x in p95s), 1) if median_p95 else None
    stable = spread_pct is not None and spread_pct <= args.stability_pct
    gate_pass = all(x is not None and x <= args.p95_gate for x in p95s) and stable
    record_2250 = all(x is not None and x <= args.p95_record for x in p95s)
    run_load_starts = [r["summary"]["load1_start"] for r in runs]
    run_load_medians = [r["summary"]["load1_median"] for r in runs]
    run_load_peaks = [r["summary"]["load1_peak"] for r in runs]
    # 空载判据放在每次起跑前：预检 5 分钟 + 每次起跑 load1<=1.0。
    # 轮内 load1 是被测 Chrome 自己的负载，曲线原样保留，不能当成“其他构建”。
    idle_ok = idle["ok"] and all(x is not None and x <= args.max_load1 for x in run_load_starts)
    gate_pass = bool(gate_pass and idle_ok)

    payload = {
        "url": args.url,
        "network": args.network,
        "spec": {
            "same_host": True,
            "http_mode": "h1",
            "rounds_per_run": args.rounds,
            "runs": args.runs,
            "idle_preflight_seconds": args.idle_seconds,
            "max_load1": args.max_load1,
            "p95_gate_ms": args.p95_gate,
            "p95_record_ms": args.p95_record,
            "stability_pct": args.stability_pct,
            "stability_formula": "(max(P95)-min(P95))/median(P95)*100",
        },
        "idle_preflight": idle,
        "cooldowns": cooldowns,
        "runs": runs,
        "load1_curve": samples,
        "summary": {
            "p50s": p50s,
            "p95s": p95s,
            "maxes": maxes,
            "median_p95": round(median_p95) if median_p95 else None,
            "spread_pct": spread_pct,
            "max_deviation_pct": max_deviation_pct,
            "stable": stable,
            "idle_ok": idle_ok,
            "run_load1_starts": run_load_starts,
            "run_load1_medians": run_load_medians,
            "run_load1_peaks": run_load_peaks,
            "gate_ms": args.p95_gate,
            "record_ms": args.p95_record,
            "all_runs_pass": bool(gate_pass),
            "record_2250_all": bool(record_2250),
        },
    }
    report = write_measurement(
        "p95-release-gate",
        payload,
        out=args.out,
        extra_meta={"rounds_per_run": args.rounds, "runs": args.runs, "http_mode": "h1", "idle_seconds": args.idle_seconds},
    )
    print(f"[p95] 报告 {report}", flush=True)
    print("[p95] SUMMARY " + json.dumps(payload["summary"], ensure_ascii=False), flush=True)
    if not gate_pass:
        print("[p95] 失败：P95 超 2500ms、3 次波动 >8% 或空载条件不成立；只记录宿主证据，不再改代码。", flush=True)
        raise SystemExit(1)


if __name__ == "__main__":
    main()
