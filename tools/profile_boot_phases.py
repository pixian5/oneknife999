#!/usr/bin/env python3
"""0.10.41 首屏分段归因：TTFB / HTML 下载与解析 / CSS 解析 / JS 下载与执行 / 首帧。

与 p95_release_gate.py 使用同一移动端 4G H1 口径，但只跑少量冷启动，采集：
- Navigation Timing：TTFB、HTML 下载、DOM/load；
- performance.mark：boot:html / css-start / css-end / first-js / main-body /
  interactive / choose-start / state-ready / first-frame；
- Resource Timing：main/vendor/start-map 的传输字节与耗时；
- 长任务：首屏到首帧之间的长任务。

用法：
    python3 tools/profile_boot_phases.py --rounds 5
    python3 tools/profile_boot_phases.py --url http://127.0.0.1:4174/?e2e=1 --rounds 5
输出：dist/measure/<版本>-<时间戳>/boot-phases.json
"""
from __future__ import annotations

import argparse
import json
import statistics
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import measure_weak_network as mw  # noqa: E402
from measure_common import write_measurement  # noqa: E402

SNAPSHOT = r"""
JSON.stringify((() => {
  const nav = performance.getEntriesByType('navigation')[0] || {};
  const marks = Object.fromEntries(performance.getEntriesByType('mark').map((e) => [e.name, Math.round(e.startTime * 10) / 10]));
  const paints = Object.fromEntries(performance.getEntriesByType('paint').map((e) => [e.name, Math.round(e.startTime * 10) / 10]));
  const resources = performance.getEntriesByType('resource')
    .filter((e) => /\.(js|css)(\?|$)/.test(e.name))
    .map((e) => ({
      name: e.name.split('/').pop(),
      start: Math.round(e.startTime * 10) / 10,
      responseEnd: Math.round(e.responseEnd * 10) / 10,
      duration: Math.round(e.duration * 10) / 10,
      transferSize: e.transferSize || 0,
      encodedBodySize: e.encodedBodySize || 0,
      protocol: e.nextHopProtocol || null
    }));
  return {
    nav: {
      requestStart: Math.round((nav.requestStart || 0) * 10) / 10,
      responseStart: Math.round((nav.responseStart || 0) * 10) / 10,
      responseEnd: Math.round((nav.responseEnd || 0) * 10) / 10,
      domInteractive: Math.round((nav.domInteractive || 0) * 10) / 10,
      domContentLoadedEventEnd: Math.round((nav.domContentLoadedEventEnd || 0) * 10) / 10,
      loadEventEnd: Math.round((nav.loadEventEnd || 0) * 10) / 10,
      transferSize: nav.transferSize || 0,
      encodedBodySize: nav.encodedBodySize || 0,
      decodedBodySize: nav.decodedBodySize || 0
    },
    marks,
    paints,
    resources,
    longTasks: (window.__longTasks || []).map((t) => ({ start: t.start, dur: t.dur }))
  };
})())
"""


def run_once(index: int, url: str, network: str) -> dict:
    port = 9920 + index
    profile = f"/tmp/oneknife-boot-phases-{port}"
    subprocess.run(["rm", "-rf", profile], check=False)
    chrome = mw.launch(port, profile, force_http1=True)
    cli = None
    try:
        deadline = time.time() + 40
        while cli is None:
            try:
                cli = mw.Cdp(port)
            except Exception:  # noqa: BLE001
                if time.time() > deadline:
                    raise SystemExit("CDP 连接超时")
                time.sleep(0.5)
        cli.call("Page.enable")
        cli.call("Runtime.enable")
        cli.call("Network.enable")
        cli.call("Runtime.addBinding", name="__oneknifeMenuReady")
        cli.call("Runtime.addBinding", name="__oneknifeGameReady")
        cli.call(
            "Emulation.setDeviceMetricsOverride",
            width=390,
            height=844,
            deviceScaleFactor=3,
            mobile=True,
        )
        cli.call("Emulation.setTouchEmulationEnabled", enabled=True, maxTouchPoints=5)
        net = mw.NETWORKS[network]
        cli.call(
            "Network.emulateNetworkConditions",
            offline=False,
            latency=net["latency"],
            downloadThroughput=net["download"] / 8,
            uploadThroughput=net["upload"] / 8,
            connectionType=net["type"],
        )
        cli.call("Page.addScriptToEvaluateOnNewDocument", source=mw.PROBE)
        cli.call("Page.navigate", url=url)

        if cli.wait_binding("__oneknifeMenuReady", timeout=90) is None:
            raise SystemExit("主菜单事件未触发")
        box = mw.click_box(cli, "#classOptions .class-option")
        if cli.wait_binding("__oneknifeGameReady", timeout=60) is None:
            raise SystemExit("进游戏事件未触发")
        # 等首帧标记与一组稳定资源条目落盘；只用于归因，不参与 P95 口径。
        deadline = time.time() + 3
        while time.time() < deadline:
            has_frame = cli.ev("Boolean(performance.getEntriesByName('boot:first-frame').length)")
            if has_frame:
                break
            time.sleep(0.05)
        time.sleep(0.15)
        raw = cli.ev(SNAPSHOT)
        data = json.loads(raw)
        data["click"] = box
        return data
    finally:
        mw.stop_chrome(chrome, cli)


def delta(a, b):
    return round(b - a, 1) if isinstance(a, (int, float)) and isinstance(b, (int, float)) else None


def derive(run: dict) -> dict:
    nav = run.get("nav", {})
    marks = run.get("marks", {})
    resources = {item["name"]: item for item in run.get("resources", [])}
    # 静态职业卡已存在时，main.js 走 pendingClass 直接 chooseClass，不再调用 setupClasses，
    # 因此 boot:interactive 可能不存在；用点击时刻作为“菜单可交互”的等价观测点。
    interactive = marks.get("boot:interactive") or marks.get("boot:choose-start")
    return {
        "ttfb_ms": nav.get("responseStart"),
        "html_download_ms": delta(nav.get("responseStart"), nav.get("responseEnd")),
        "html_parse_to_boot_html_ms": delta(nav.get("responseStart"), marks.get("boot:html")),
        "css_parse_ms": delta(marks.get("boot:css-start"), marks.get("boot:css-end")),
        "html_to_first_js_ms": delta(nav.get("responseEnd"), marks.get("boot:first-js")),
        "js_eval_ms": delta(marks.get("boot:first-js"), marks.get("boot:main-body")),
        "main_to_interactive_ms": delta(marks.get("boot:main-body"), interactive),
        "interactive_ms": interactive,
        "choose_to_state_ms": delta(marks.get("boot:choose-start"), marks.get("boot:state-ready")),
        "state_to_first_frame_ms": delta(marks.get("boot:state-ready"), marks.get("boot:first-frame")),
        "first_frame_ms": marks.get("boot:first-frame"),
        "main_transfer_kb": round(resources.get("main.js", {}).get("transferSize", 0) / 1024, 1),
        "main_duration_ms": resources.get("main.js", {}).get("duration"),
        "vendor_transfer_kb": round(resources.get("vendor.js", {}).get("transferSize", 0) / 1024, 1),
        "vendor_duration_ms": resources.get("vendor.js", {}).get("duration"),
        "start_map_transfer_kb": round(resources.get("start-map.js", {}).get("transferSize", 0) / 1024, 1),
        "start_map_duration_ms": resources.get("start-map.js", {}).get("duration"),
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="http://127.0.0.1:4174/?e2e=1")
    ap.add_argument("--rounds", type=int, default=5)
    ap.add_argument("--network", choices=sorted(mw.NETWORKS), default="4g")
    ap.add_argument("--out", default=None)
    ap.add_argument("--kind", default="boot-phases")
    args = ap.parse_args()

    runs = []
    for i in range(args.rounds):
        raw = run_once(i, args.url, args.network)
        row = {**derive(raw), "raw": raw}
        runs.append(row)
        print(
            f"[phases] 轮{i + 1}/{args.rounds} "
            f"TTFB={row['ttfb_ms']} HTML={row['html_download_ms']} CSS={row['css_parse_ms']} "
            f"JS等待={row['html_to_first_js_ms']} JS执行={row['js_eval_ms']} "
            f"interactive={row['interactive_ms']} 首帧={row['first_frame_ms']}",
            flush=True,
        )

    def med(key: str):
        vals = [r[key] for r in runs if isinstance(r.get(key), (int, float))]
        return round(statistics.median(vals), 1) if vals else None

    summary_keys = [
        "ttfb_ms",
        "html_download_ms",
        "css_parse_ms",
        "html_to_first_js_ms",
        "js_eval_ms",
        "main_to_interactive_ms",
        "interactive_ms",
        "choose_to_state_ms",
        "state_to_first_frame_ms",
        "first_frame_ms",
        "main_transfer_kb",
        "vendor_transfer_kb",
        "start_map_transfer_kb",
    ]
    payload = {
        "url": args.url,
        "network": mw.NETWORKS[args.network]["label"],
        "rounds": args.rounds,
        "median": {key: med(key) for key in summary_keys},
        "runs": runs,
    }
    report = write_measurement(args.kind, payload, out=args.out)
    print("[phases] MEDIAN " + json.dumps(payload["median"], ensure_ascii=False), flush=True)
    print(f"[phases] 报告：{report}", flush=True)


if __name__ == "__main__":
    main()
