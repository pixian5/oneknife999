#!/usr/bin/env python3
"""0.10.28 离线续档回归：在线进游戏 → 断网重载 → 恢复网络重载。

只用于本地/CI 的显式测试地址 `?e2e=1&sw=1`：main.js 只有看到 sw=1 才在 TEST_MODE 下注册 SW。
验证点：
- SW 缓存里确实有 chunks/start-map.js 与 chunks/maps.js；
- 断网重载后自动读档进入同一张图，玩家等级/坐标延续，页面异常为 0；
- 恢复网络重载后仍能续档，页面异常为 0。

跑法：
    python3 tools/measure_offline_resume.py --rounds 3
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


def ev(cli, expr, await_promise=False):
    return cli.ev(expr, await_promise=await_promise)


def wait_for(cli, expr, timeout=30, interval=0.1):
    deadline = time.time() + timeout
    while time.time() < deadline:
        if ev(cli, expr):
            return True
        time.sleep(interval)
    return False


def set_offline(cli, offline):
    cli.call(
        "Network.emulateNetworkConditions",
        offline=offline,
        latency=0 if offline else 20,
        downloadThroughput=-1 if offline else 20_000_000 / 8,
        uploadThroughput=-1 if offline else 20_000_000 / 8,
        connectionType="none" if offline else "wifi",
    )


def collect_errors(cli):
    errors = []
    for e in cli.events:
        if e.get("method") == "Runtime.exceptionThrown":
            d = e.get("params", {}).get("exceptionDetails", {})
            errors.append({"type": "exception", "text": d.get("text", ""), "url": d.get("url", "")})
        elif e.get("method") == "Log.entryAdded":
            entry = e.get("params", {}).get("entry", {})
            if entry.get("level") == "error" and "favicon" not in entry.get("url", ""):
                errors.append({"type": "console", "text": entry.get("text", ""), "url": entry.get("url", "")})
    return errors[:20]


def snap(cli):
    raw = ev(cli, "JSON.stringify(window.__ONEKNIFE_E2E__?.snapshot?.() || null)")
    try:
        return json.loads(raw) if raw else None
    except json.JSONDecodeError:
        return None


def cache_keys(cli):
    # 注意：页面的 caches API 必须真正 await；用 Runtime.evaluate 的 awaitPromise 直接取值，
    # 不能把 async IIFE 包在 JSON.stringify 里（拿到的会是 Promise 自身的 "{}"）。
    result = cli.call(
        "Runtime.evaluate",
        expression="(async()=>{const keys=await caches.keys();const hit=[];"
        "for(const k of keys){const c=await caches.open(k);"
        "for(const p of ['chunks/start-map.js','chunks/maps.js']) if(await c.match(new URL(p,location.href).href)) hit.push(k+'|'+p);}"
        "return hit;})()",
        awaitPromise=True,
        returnByValue=True,
    )
    value = result.get("result", {}).get("value")
    return value if isinstance(value, list) else []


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
    set_offline(cli, False)
    cli.call("Page.navigate", url=url)

    if not wait_for(cli, "Boolean(navigator.serviceWorker && navigator.serviceWorker.controller)", 45):
        chrome.terminate()
        raise SystemExit("SW 未接管页面")
    if not wait_for(cli, "Boolean(document.querySelector('#classOptions .class-option'))", 30):
        chrome.terminate()
        raise SystemExit("职业卡未出现")
    ev(cli, "document.querySelector('#classOptions .class-option').click()")
    if not wait_for(cli, "Boolean(window.__ONEKNIFE_E2E__?.hasGameplay?.())", 30):
        chrome.terminate()
        raise SystemExit("在线选职业后没有进入游戏")
    if not wait_for(cli, "Boolean(window.__ONEKNIFE_E2E__?.maps?.ready)", 15):
        chrome.terminate()
        raise SystemExit("在线完整地图未就绪")
    time.sleep(0.8)
    online = snap(cli) or {}
    online_cache = cache_keys(cli)

    # 断网重载
    cli.events.clear()
    set_offline(cli, True)
    cli.call("Page.reload", ignoreCache=False)
    if not wait_for(cli, "Boolean(window.__ONEKNIFE_E2E__?.hasGameplay?.())", 35):
        chrome.terminate()
        raise SystemExit("断网重载后没有续档")
    offline = snap(cli) or {}
    offline["errors"] = collect_errors(cli)
    offline["sw_controlled"] = bool(ev(cli, "Boolean(navigator.serviceWorker.controller)"))

    # 恢复网络重载
    cli.events.clear()
    set_offline(cli, False)
    cli.call("Page.reload", ignoreCache=False)
    if not wait_for(cli, "Boolean(window.__ONEKNIFE_E2E__?.hasGameplay?.())", 35):
        chrome.terminate()
        raise SystemExit("恢复网络后没有续档")
    reconnect = snap(cli) or {}
    reconnect["errors"] = collect_errors(cli)
    reconnect["sw_controlled"] = bool(ev(cli, "Boolean(navigator.serviceWorker.controller)"))

    chrome.terminate()
    time.sleep(0.5)
    return {
        "online": {
            "map": online.get("currentMapId"),
            "class": online.get("classId"),
            "level": online.get("player", {}).get("level"),
            "x": online.get("player", {}).get("x"),
            "cache": online_cache,
        },
        "offline": {
            "map": offline.get("currentMapId"),
            "class": offline.get("classId"),
            "level": offline.get("player", {}).get("level"),
            "x": offline.get("player", {}).get("x"),
            "sw_controlled": offline["sw_controlled"],
            "errors": offline["errors"],
        },
        "reconnect": {
            "map": reconnect.get("currentMapId"),
            "class": reconnect.get("classId"),
            "level": reconnect.get("player", {}).get("level"),
            "x": reconnect.get("player", {}).get("x"),
            "sw_controlled": reconnect["sw_controlled"],
            "errors": reconnect["errors"],
        },
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="http://127.0.0.1:4174/?e2e=1&sw=1")
    ap.add_argument("--rounds", type=int, default=3)
    ap.add_argument("--port", type=int, default=9600)
    ap.add_argument("--kind", default="offline-resume-0.10.28")
    args = ap.parse_args()

    try:
        with urllib.request.urlopen("http://127.0.0.1:4174/main.js", timeout=5) as resp:
            if resp.status != 200:
                raise SystemExit("4174 异常")
    except Exception as exc:  # noqa: BLE001
        raise SystemExit(f"4174 没有服务：{exc}")

    runs = []
    for i in range(args.rounds):
        r = run_once(args.port + i, f"/tmp/oneknife-offline-resume-{args.port + i}", args.url)
        print(f"[offline-resume] 第 {i + 1} 轮：{json.dumps(r, ensure_ascii=False)}", flush=True)
        runs.append(r)

    def same(a, b):
        return a and b and a.get("map") == b.get("map") and a.get("class") == b.get("class") and a.get("level") == b.get("level")

    summary = {
        "runs": runs,
        "all_cache_has_start_map": all(any("start-map.js" in k for k in r["online"]["cache"]) for r in runs),
        "all_cache_has_maps": all(any("maps.js" in k for k in r["online"]["cache"]) for r in runs),
        "all_offline_resumed_same_map": all(same(r["online"], r["offline"]) for r in runs),
        "all_reconnect_resumed_same_map": all(same(r["online"], r["reconnect"]) for r in runs),
        "offline_page_errors": sum(len(r["offline"].get("errors", [])) for r in runs),
        "reconnect_page_errors": sum(len(r["reconnect"].get("errors", [])) for r in runs),
        "all_sw_controlled": all(r["offline"].get("sw_controlled") and r["reconnect"].get("sw_controlled") for r in runs),
    }
    report = write_measurement(
        args.kind,
        summary,
        extra_meta={"url": args.url, "rounds": args.rounds, "viewport": "390x844", "network": "online -> offline reload -> online reload"},
    )
    print("[offline-resume] SUMMARY " + json.dumps(summary, ensure_ascii=False), flush=True)
    print(f"[offline-resume] 报告：{report}", flush=True)


if __name__ == "__main__":
    main()
