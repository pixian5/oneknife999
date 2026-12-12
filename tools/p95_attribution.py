#!/usr/bin/env python3
"""0.10.32 页面内 P95 归因：同宿主、同构建，低/中/高负载窗口各 8 轮 h1/h2。

逐轮记录：
- 宿主 load1（轮内采样中位数/最大值）与 CPU 占用；
- 出口 TCP RTT（默认到 Instabox 443）；
- 首屏 JS TTFB（中位）与 main.js TTFB；
- 页面内 page_controllable_ms、端到端 controllable_ms；
- longtask top3。

用法：
    python3 tools/p95_attribution.py --url http://127.0.0.1:4174/?e2e=1 \
        --windows low:0,mid:2,high:6 --rounds 8 --http-modes h2,h1
"""
from __future__ import annotations

import argparse
import json
import math
import socket
import statistics
import subprocess
import sys
import threading
import time
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import measure_weak_network as mw  # noqa: E402
from measure_common import write_measurement  # noqa: E402


def read_load1() -> float:
    try:
        return float(Path("/proc/loadavg").read_text().split()[0])
    except Exception:  # noqa: BLE001
        return 0.0


def read_cpu_times() -> tuple[int, int]:
    """返回 (总 jiffies, 空闲 jiffies)。"""
    fields = Path("/proc/stat").read_text().splitlines()[0].split()[1:]
    values = [int(x) for x in fields]
    total = sum(values)
    idle = values[3] + (values[4] if len(values) > 4 else 0)
    return total, idle


class HostSampler(threading.Thread):
    def __init__(self, interval: float = 0.2):
        super().__init__(daemon=True)
        self.interval = interval
        self._stopped = threading.Event()
        self.loads: list[float] = []
        self.cpu_start = read_cpu_times()

    def run(self) -> None:
        while not self._stopped.is_set():
            self.loads.append(read_load1())
            time.sleep(self.interval)

    def stop(self) -> dict:
        self._stopped.set()
        self.join(timeout=2)
        self.loads.append(read_load1())
        cpu_end = read_cpu_times()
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


def tcp_rtt_ms(host: str, port: int = 443, samples: int = 5) -> float | None:
    """到出口的 TCP 握手 RTT 中位数；不发送 HTTP，避免影响被测页面。"""
    try:
        infos = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
        ip = infos[0][4][0]
        vals: list[float] = []
        for _ in range(samples):
            t0 = time.perf_counter()
            with socket.create_connection((ip, port), timeout=3):
                vals.append((time.perf_counter() - t0) * 1000)
            time.sleep(0.1)
        return round(statistics.median(vals), 1) if vals else None
    except Exception:  # noqa: BLE001
        return None


def ttfb_of(result: dict) -> tuple[int | None, int | None]:
    vals = [x.get("ttfb") for x in result.get("menu_js_detail", []) if isinstance(x.get("ttfb"), (int, float))]
    main = [x.get("ttfb") for x in result.get("menu_js_detail", []) if x.get("name") == "main.js" and isinstance(x.get("ttfb"), (int, float))]
    return (
        round(statistics.median(vals)) if vals else None,
        round(main[0]) if main else None,
    )


def p95(vals: list[float]) -> int | None:
    vals = sorted(vals)
    return round(vals[max(0, math.ceil(0.95 * len(vals)) - 1)]) if vals else None


def pearson(xs: list[float], ys: list[float]) -> float | None:
    if len(xs) < 3 or len(xs) != len(ys):
        return None
    mx, my = statistics.mean(xs), statistics.mean(ys)
    num = sum((x - mx) * (y - my) for x, y in zip(xs, ys))
    den = math.sqrt(sum((x - mx) ** 2 for x in xs) * sum((y - my) ** 2 for y in ys))
    return round(num / den, 3) if den else None


def start_load(workers: int) -> list[subprocess.Popen]:
    """用 yes 占满 CPU；workers=0 表示空载。"""
    procs = []
    for _ in range(workers):
        procs.append(subprocess.Popen(["yes"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))
    return procs


def stop_load(procs: list[subprocess.Popen]) -> None:
    for p in procs:
        p.terminate()
    for p in procs:
        try:
            p.wait(timeout=2)
        except subprocess.TimeoutExpired:
            p.kill()


def run_window(label: str, workers: int, url: str, rounds: int, http_modes: list[str], host: str, network: str, port_base: int, rtt_host: str) -> dict:
    procs = start_load(workers)
    if workers:
        # 让 load1 爬升到目标区间；不伪造数据，报告记录实际采样值。
        time.sleep(12)
    rows = []
    try:
        total_rounds = rounds * len(http_modes)
        for i in range(total_rounds):
            mode = http_modes[i % len(http_modes)]
            sampler = HostSampler()
            sampler.start()
            rtt = tcp_rtt_ms(rtt_host)
            r = mw.run_once(
                port_base + i,
                f"/tmp/oneknife-p95attr-{port_base}-{i}",
                url,
                network,
                False,
                force_http1=(mode == "h1"),
            )
            host_metrics = sampler.stop()
            ttfb, main_ttfb = ttfb_of(r)
            row = {
                "window": label,
                "round": i + 1,
                "http_mode": mode,
                "page_controllable_ms": r["page_controllable_ms"],
                "controllable_ms": r["controllable_ms"],
                "click_gap_ms": r["click_gap_ms"],
                "ttfb_ms": ttfb,
                "ttfb_main_ms": main_ttfb,
                "egress_rtt_ms": rtt,
                "long_tasks_top3": r.get("long_tasks_top3", []),
                "protocols": [x.get("protocol") for x in r.get("menu_js_detail", [])],
                "js_connection_count": r.get("network_diag", {}).get("js_connection_count"),
                "max_inflight": r.get("network_diag", {}).get("max_inflight"),
                **host_metrics,
            }
            rows.append(row)
            print(
                f"[attr] {label} 轮{i+1}/{total_rounds} {mode} page={row['page_controllable_ms']} "
                f"load1={row['load1_avg']} cpu={row['cpu_pct']}% rtt={rtt} ttfb={ttfb} "
                f"top1={row['long_tasks_top3'][0]['dur'] if row['long_tasks_top3'] else None}",
                flush=True,
            )
    finally:
        stop_load(procs)
        time.sleep(2)
    return {
        "label": label,
        "load_workers": workers,
        "rounds": rows,
        "summary": summarize(rows),
    }


def summarize(rows: list[dict]) -> dict:
    def vals(key: str, subset: list[dict] | None = None) -> list[float]:
        return [r[key] for r in (subset if subset is not None else rows) if isinstance(r.get(key), (int, float))]

    def p50(v: list[float]) -> int | None:
        return round(statistics.median(v)) if v else None

    out = {}
    for mode in ("h2", "h1", "all"):
        subset = rows if mode == "all" else [r for r in rows if r["http_mode"] == mode]
        if not subset:
            continue
        page = vals("page_controllable_ms", subset)
        e2e = vals("controllable_ms", subset)
        out[mode] = {
            "rounds": len(subset),
            "page_p50": p50(page),
            "page_p95": p95(page),
            "e2e_p50": p50(e2e),
            "e2e_p95": p95(e2e),
            "ttfb_p50": p50(vals("ttfb_ms", subset)),
            "load1_avg_median": round(statistics.median(vals("load1_avg", subset)), 2) if vals("load1_avg", subset) else None,
            "load1_peak": round(max(vals("load1_peak", subset)), 2) if vals("load1_peak", subset) else None,
            "cpu_pct_median": round(statistics.median(vals("cpu_pct", subset)), 1) if vals("cpu_pct", subset) else None,
            "egress_rtt_p50": p50(vals("egress_rtt_ms", subset)),
            "top1_longtask_ms": round(max((r["long_tasks_top3"][0]["dur"] for r in subset if r.get("long_tasks_top3")), default=0)),
        }
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="http://127.0.0.1:4174/?e2e=1")
    ap.add_argument("--network", choices=sorted(mw.NETWORKS), default="4g")
    ap.add_argument("--rounds", type=int, default=8, help="每个窗口的轮数；h1/h2 交替")
    ap.add_argument("--http-modes", default="h2,h1")
    ap.add_argument("--windows", default="low:0,mid:2,high:6", help="label:CPU占用进程数")
    ap.add_argument("--port", type=int, default=9000)
    ap.add_argument("--rtt-host", default="8080-agqxoy6u363jxgfufg2onqxbm4.instabox.tech", help="出口 TCP RTT 目标；默认 Instabox 公网宿主")
    args = ap.parse_args()
    modes = [x.strip().lower() for x in args.http_modes.split(",") if x.strip()]
    if any(x not in ("h1", "h2") for x in modes):
        raise SystemExit("--http-modes 只能是 h1/h2")
    windows = []
    for item in args.windows.split(","):
        label, workers = item.split(":", 1)
        windows.append((label.strip(), int(workers)))

    host = urlsplit(args.url).hostname or "127.0.0.1"
    report_windows = []
    for idx, (label, workers) in enumerate(windows):
        print(f"[attr] 开始窗口 {label} workers={workers}", flush=True)
        report_windows.append(
            run_window(label, workers, args.url, args.rounds, modes, host, args.network, args.port + idx * 100, args.rtt_host)
        )

    all_rows = [r for w in report_windows for r in w["rounds"]]
    correlations = {}
    for mode in ("all", "h2", "h1"):
        rows = all_rows if mode == "all" else [r for r in all_rows if r["http_mode"] == mode]
        xs = [r["load1_avg"] for r in rows if isinstance(r.get("load1_avg"), (int, float))]
        ys = [r["page_controllable_ms"] for r in rows if isinstance(r.get("load1_avg"), (int, float))]
        correlations[mode] = pearson(xs, ys)
    payload = {
        "url": args.url,
        "network": args.network,
        "windows": report_windows,
        "correlation": correlations,
        "all_rounds": len(all_rows),
    }
    report = write_measurement(
        "p95-attribution-0.10.32",
        payload,
        extra_meta={"rounds_per_window": args.rounds, "http_modes": modes, "window_spec": args.windows},
    )
    print(f"[attr] 报告 {report}")
    print(json.dumps({"correlation": correlations, "summaries": {w["label"]: w["summary"] for w in report_windows}}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
