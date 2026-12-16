#!/usr/bin/env python3
"""离线重连测量（0.10.26）：生产 SW 路径，不带 ?e2e=1。

流程（每轮独立 profile）：
1. 在线首访，等 SW ready 且页面受控，并给图片缓存留 2s；
2. 断网重载：SW 应回退缓存壳，记录 FCP、职业卡可见（可交互）、JS 异常/失败请求；
3. 恢复网络重载：记录同样的指标，确认能回到在线版本。

跑法：
    python3 tools/measure_offline_reconnect.py --rounds 3
"""
import argparse
import json
import statistics
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
from measure_common import write_measurement  # noqa: E402
from measure_weak_network import Cdp, launch  # noqa: E402

PROBE = """
window.__menuAt = null;
window.__paint = {};
try {
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) window.__paint[entry.name] = Math.round(entry.startTime * 10) / 10;
  }).observe({ type: "paint", buffered: true });
} catch (_) {}
const t = setInterval(() => {
  if (document.querySelector('#classOptions .class-option')) {
    window.__menuAt = Math.round(performance.now());
    clearInterval(t);
  }
}, 30);
"""


def wait_card(cli, timeout=30):
    deadline = time.time() + timeout
    while time.time() < deadline:
        v = cli.ev("window.__menuAt === null ? null : window.__menuAt")
        if v:
            return v
        time.sleep(0.1)
    return None


def snapshot(cli):
    fcp = cli.ev(
        "(()=>{const e=performance.getEntriesByName('first-contentful-paint')[0];"
        "return e?e.startTime:(window.__paint&&window.__paint['first-contentful-paint'])||null})()"
    )
    marks = cli.ev("JSON.stringify(Object.fromEntries(performance.getEntriesByType('mark').map(e=>[e.name,Math.round(e.startTime*10)/10])))")
    try:
        marks = json.loads(marks) if marks else {}
    except json.JSONDecodeError:
        marks = {}
    return {"fcp_ms": round(fcp) if fcp else None, "marks": marks}


def collect_errors(cli):
    req_urls = {}
    errors, failed = [], []
    for e in cli.events:
        if e.get("method") == "Network.requestWillBeSent":
            req_urls[e["params"].get("requestId")] = e["params"].get("request", {}).get("url", "")
    for e in cli.events:
        method = e.get("method")
        p = e.get("params", {})
        if method == "Runtime.exceptionThrown":
            d = p.get("exceptionDetails", {})
            errors.append({"type": "exception", "text": d.get("text", ""), "url": d.get("url", "")})
        elif method == "Log.entryAdded":
            entry = p.get("entry", {})
            if entry.get("level") == "error" and "favicon" not in entry.get("url", ""):
                errors.append({"type": "console", "text": entry.get("text", ""), "url": entry.get("url", "")})
        elif method == "Network.loadingFailed":
            url = req_urls.get(p.get("requestId"), "")
            if p.get("canceled") or "favicon" in url:
                continue
            failed.append({"text": p.get("errorText", ""), "url": url})
    return errors[:20], failed[:30]


def set_offline(cli, offline):
    cli.call(
        "Network.emulateNetworkConditions",
        offline=offline,
        latency=0 if offline else 40,
        downloadThroughput=-1 if offline else 10_000_000 / 8,
        uploadThroughput=-1 if offline else 10_000_000 / 8,
        connectionType="none" if offline else "wifi",
    )


def run_once(port, profile, url):
    subprocess.run(["rm", "-rf", profile], check=False)
    chrome = launch(port, profile)
    deadline = time.time() + 40
    cli = None
    while cli is None:
        try:
            cli = Cdp(port)
        except Exception:
            if time.time() > deadline:
                chrome.terminate()
                raise SystemExit("CDP 连接超时")
            time.sleep(0.5)

    cli.call("Page.enable")
    cli.call("Runtime.enable")
    cli.call("Log.enable")
    cli.call("Network.enable")
    cli.call("Emulation.setDeviceMetricsOverride", width=390, height=844, deviceScaleFactor=3, mobile=True)
    cli.call("Emulation.setTouchEmulationEnabled", enabled=True, maxTouchPoints=5)
    cli.call("Page.addScriptToEvaluateOnNewDocument", source=PROBE)
    set_offline(cli, False)
    cli.call("Page.navigate", url=url)

    # 等 SW ready + 页面受控；首次 SW install 需要把壳写进 Cache Storage。
    cli.ev("navigator.serviceWorker.ready.then(()=>true)", await_promise=True)
    if not wait_card(cli, 30):
        chrome.terminate()
        raise SystemExit("在线首访职业卡没出现")
    time.sleep(2.0)  # 给首屏图片留缓存时间，离线菜单不至于全是破图
    if not cli.ev("navigator.serviceWorker.controller !== null"):
        cli.call("Page.reload", ignoreCache=False)
        if not wait_card(cli, 30):
            chrome.terminate()
            raise SystemExit("受控重载后职业卡没出现")
        time.sleep(1.0)

    # 在线基线（不参与验收，只用来确认同一页面在线可交互）
    online = snapshot(cli)
    online["menu_ms"] = wait_card(cli, 1)
    online["errors"], online["failed_requests"] = collect_errors(cli)

    # 断网重载
    cli.events.clear()
    set_offline(cli, True)
    cli.call("Page.reload", ignoreCache=False)
    offline_menu = wait_card(cli, 30)
    offline = snapshot(cli)
    offline["menu_ms"] = offline_menu
    offline["errors"], offline["failed_requests"] = collect_errors(cli)
    offline["sw_controlled"] = bool(cli.ev("navigator.serviceWorker.controller !== null"))

    # 恢复网络重载
    cli.events.clear()
    set_offline(cli, False)
    cli.call("Page.reload", ignoreCache=False)
    reconnect_menu = wait_card(cli, 30)
    reconnect = snapshot(cli)
    reconnect["menu_ms"] = reconnect_menu
    reconnect["errors"], reconnect["failed_requests"] = collect_errors(cli)

    chrome.terminate()
    time.sleep(0.5)
    return {"online": online, "offline": offline, "reconnect": reconnect}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="http://127.0.0.1:4174/")
    ap.add_argument("--rounds", type=int, default=3)
    ap.add_argument("--port", type=int, default=9500)
    ap.add_argument("--kind", default="weak-network-0.10.26-offline-reconnect")
    args = ap.parse_args()

    try:
        with urllib.request.urlopen("http://127.0.0.1:4174/main.js", timeout=5) as resp:
            if resp.status != 200:
                raise SystemExit("4174 异常")
    except Exception as exc:  # noqa: BLE001
        raise SystemExit(f"4174 没有服务：{exc}")

    runs = []
    for i in range(args.rounds):
        port = args.port + i
        r = run_once(port, f"/tmp/oneknife-offline-{port}", args.url)
        print(f"[offline] 第 {i + 1} 轮：{json.dumps(r, ensure_ascii=False)}", flush=True)
        runs.append(r)

    def med(path, key):
        vals = []
        for r in runs:
            v = r.get(path, {}).get(key)
            if isinstance(v, (int, float)):
                vals.append(v)
        return round(statistics.median(vals)) if vals else None

    summary = {
        "runs": runs,
        "median": {
            "offline_fcp_ms": med("offline", "fcp_ms"),
            "offline_menu_ms": med("offline", "menu_ms"),
            "reconnect_fcp_ms": med("reconnect", "fcp_ms"),
            "reconnect_menu_ms": med("reconnect", "menu_ms"),
        },
        "offline_page_errors": sum(len(r.get("offline", {}).get("errors", [])) for r in runs),
        "offline_failed_requests": sum(len(r.get("offline", {}).get("failed_requests", [])) for r in runs),
        "reconnect_page_errors": sum(len(r.get("reconnect", {}).get("errors", [])) for r in runs),
        "reconnect_failed_requests": sum(len(r.get("reconnect", {}).get("failed_requests", [])) for r in runs),
        "all_sw_controlled": all(r.get("offline", {}).get("sw_controlled") for r in runs),
    }
    report = write_measurement(
        args.kind,
        summary,
        extra_meta={"url": args.url, "rounds": args.rounds, "viewport": "390x844", "network": "offline -> online"},
    )
    print("[offline] SUMMARY " + json.dumps(summary, ensure_ascii=False), flush=True)
    print(f"[offline] 报告：{report}", flush=True)


if __name__ == "__main__":
    main()
