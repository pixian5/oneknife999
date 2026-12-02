#!/usr/bin/env python3
"""弱网首屏测量（0.10.25 归档：dist/measure/<版本>-<时间戳>/）。

390×844 手机视口 + 4G 节流（RTT 150ms / 1.6Mbps）。
三个时间点，全部以 navigationStart 为 0：
- FCP：首次内容绘制（PerformancePaintTiming）；
- 主菜单：`#classOptions .class-option` 出现；
- 可交互：点职业卡进游戏后，场上出现第一只怪，且按 D 能让角色真的移动。

跑法：
    python3 tools/measure_weak_network.py --rounds 3
    python3 tools/measure_weak_network.py --rounds 1 --kind weak-network-gzip --url http://127.0.0.1:4175/?e2e=1
"""
import argparse
import json
import statistics
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

import websocket

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
from measure_common import write_measurement  # noqa: E402
DEFAULT_CHROME = "/opt/vm/preinstall/ms-playwright/chromium-1169/chrome-linux/chrome"
PROBE = """
window.__menuAt = null;
const t = setInterval(() => {
  if (document.querySelector('#classOptions .class-option')) {
    window.__menuAt = Math.round(performance.now());
    clearInterval(t);
  }
}, 30);
"""


class Cdp:
    def __init__(self, port):
        pages = json.loads(urllib.request.urlopen(f"http://127.0.0.1:{port}/json/list", timeout=5).read())
        page = next(p for p in pages if p.get("type") == "page")
        self.ws = websocket.create_connection(page["webSocketDebuggerUrl"], timeout=30, origin="http://127.0.0.1")
        self.seq = 0
        self.events = []

    def call(self, method, **params):
        self.seq += 1
        self.ws.send(json.dumps({"id": self.seq, "method": method, "params": params}))
        while True:
            msg = json.loads(self.ws.recv())
            if "method" in msg:
                self.events.append(msg)
            if msg.get("id") == self.seq:
                if "error" in msg:
                    raise RuntimeError(msg["error"])
                return msg.get("result", {})

    def ev(self, expr, await_promise=False):
        res = self.call("Runtime.evaluate", expression=expr, returnByValue=True, awaitPromise=await_promise)
        return res.get("result", {}).get("value")


def launch(port, profile):
    chrome = "/opt/vm/preinstall/ms-playwright/chromium-1169/chrome-linux/chrome"
    import os

    chrome = os.environ.get("ONEKNIFE_CHROMIUM_PATH", DEFAULT_CHROME)
    return subprocess.Popen(
        [
            chrome,
            "--headless=new",
            f"--remote-debugging-port={port}",
            f"--user-data-dir={profile}",
            "--no-first-run",
            "--disable-gpu",
            "--mute-audio",
            "--remote-allow-origins=*",
            "about:blank",
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        start_new_session=True,
    )


def click_box(cli, selector):
    box = json.loads(
        cli.ev(
            "(()=>{const e=document.querySelector('%s');if(!e)return 'null';"
            "const r=e.getBoundingClientRect();return JSON.stringify({x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)})})()"
            % selector
        )
    )
    for kind in ("mousePressed", "mouseReleased"):
        cli.call("Input.dispatchMouseEvent", type=kind, x=box["x"], y=box["y"], button="left", clickCount=1)
    return box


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
    cli.call("Network.enable")
    cli.call(
        "Emulation.setDeviceMetricsOverride",
        width=390,
        height=844,
        deviceScaleFactor=3,
        mobile=True,
    )
    cli.call("Emulation.setTouchEmulationEnabled", enabled=True, maxTouchPoints=5)
    cli.call(
        "Network.emulateNetworkConditions",
        offline=False,
        latency=150,
        downloadThroughput=1_600_000 / 8,
        uploadThroughput=750_000 / 8,
        connectionType="cellular4g",
    )
    cli.call("Page.addScriptToEvaluateOnNewDocument", source=PROBE)
    cli.call("Page.navigate", url=url)

    menu_at = None
    deadline = time.time() + 90
    while time.time() < deadline:
        menu_at = cli.ev("window.__menuAt === null ? null : window.__menuAt")
        if menu_at:
            break
        time.sleep(0.2)
    if not menu_at:
        chrome.terminate()
        raise SystemExit("主菜单没出现")

    res_at_menu = cli.ev(
        "JSON.stringify(performance.getEntriesByType('resource').map(e=>({n:e.name.split('/').pop(),t:e.transferSize||0,d:Math.round(e.duration)}))"
        ".sort((a,b)=>b.t-a.t).slice(0,8))"
    )
    bytes_at_menu = cli.ev("performance.getEntriesByType('resource').reduce((s,e)=>s+(e.transferSize||0),0)")
    # 0.10.24：首屏 JS 传输量与请求数（transferSize 已含 br/gzip 压缩后的实际字节）。
    menu_js = cli.ev(
        "JSON.stringify((()=>{const es=performance.getEntriesByType('resource').filter(e=>e.name.endsWith('.js'));"
        "return {kb:Math.round(es.reduce((s,e)=>s+(e.transferSize||0),0)/1024),count:es.length,"
        "requests:performance.getEntriesByType('resource').length,"
        "names:es.map(e=>e.name.split('/').pop())};})())"
    )
    menu_js = json.loads(menu_js) if menu_js else {"kb": 0, "count": 0, "requests": 0, "names": []}
    menu_marks_raw = cli.ev(
        "JSON.stringify(Object.fromEntries(performance.getEntriesByType('mark').map(e=>[e.name,Math.round(e.startTime*10)/10])))"
    )
    try:
        menu_marks = json.loads(menu_marks_raw) if menu_marks_raw else {}
    except json.JSONDecodeError:
        menu_marks = {}
    fcp = json.loads(
        cli.ev(
            "JSON.stringify((performance.getEntriesByName('first-contentful-paint')[0]||{}).startTime||null)"
        )
    )

    # 进游戏：点第一张职业卡
    box = click_box(cli, "#classOptions .class-option")
    print(f"[weak] 点击职业卡 {box}", flush=True)
    print(
        "[weak] 命中元素："
        + str(
            cli.ev(
                "(()=>{const e=document.elementFromPoint(%d,%d);return e?e.tagName+'.'+e.className:'null'})()"
                % (box["x"], box["y"])
            )
        ),
        flush=True,
    )

    in_game = None
    null_logged = False
    deadline = time.time() + 60
    while time.time() < deadline:
        raw = cli.ev("window.__ONEKNIFE_E2E__ ? JSON.stringify(__ONEKNIFE_E2E__.snapshot()) : null")
        if raw:
            snap = json.loads(raw)
            if snap is None:
                if not null_logged:
                    null_logged = True
                    print("[weak] snapshot=null，最近日志：" + str(cli.ev("JSON.stringify((__ONEKNIFE_E2E__.logs?.()||[]).slice(-4))"))[:600], flush=True)
                time.sleep(1)
                continue
            if snap.get("entities"):
                in_game = round(cli.ev("performance.now()"))
                break
        time.sleep(0.2)
    if not in_game:
        chrome.terminate()
        raise SystemExit("进不了游戏")

    # 能不能动：按 D 400ms，看 x 是否变化
    x0 = cli.ev("__ONEKNIFE_E2E__.snapshot().player.x")
    cli.call("Input.dispatchKeyEvent", type="keyDown", key="d", code="KeyD", windowsVirtualKeyCode=68)
    time.sleep(0.4)
    cli.call("Input.dispatchKeyEvent", type="keyUp", key="d", code="KeyD", windowsVirtualKeyCode=68)
    time.sleep(0.2)
    x1 = cli.ev("__ONEKNIFE_E2E__.snapshot().player.x")
    controllable = cli.ev("performance.now()")
    moved = abs(x1 - x0) > 2

    # 首屏传输量（KB）
    bytes_in = 0
    for e in cli.events:
        if e.get("method") == "Network.loadingFinished":
            bytes_in += e["params"].get("encodedDataLength", 0)
    chrome.terminate()
    time.sleep(0.5)
    return {
        "fcp_ms": round(fcp) if fcp else None,
        "menu_ms": round(menu_at),
        "in_game_ms": in_game,
        "controllable_ms": round(controllable),
        "moved": moved,
        "first_screen_kb": round(bytes_in / 1024),
        "menu_kb": round((bytes_at_menu or 0) / 1024),
        "menu_js_kb": menu_js["kb"],
        "menu_js_count": menu_js["count"],
        "menu_requests": menu_js["requests"],
        "menu_js_names": menu_js["names"],
        "menu_marks": menu_marks,
        "menu_top": json.loads(res_at_menu) if res_at_menu else [],
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="http://127.0.0.1:4174/?e2e=1")
    ap.add_argument("--rounds", type=int, default=3)
    ap.add_argument("--port", type=int, default=9360)
    ap.add_argument("--out", default=None, help="兼容旧路径；默认 dist/measure/<版本>-<时间戳>/weak-network.json")
    ap.add_argument("--kind", default="weak-network", help="报告文件名前缀；gzip 口径用 weak-network-gzip")
    args = ap.parse_args()

    try:
        with urllib.request.urlopen("http://127.0.0.1:4174/src/main.js", timeout=5) as resp:
            if resp.status != 200:
                raise SystemExit("4174 异常")
    except Exception as exc:  # noqa: BLE001
        raise SystemExit(f"4174 没有服务：{exc}")

    runs = []
    for i in range(args.rounds):
        port = args.port + i
        r = run_once(port, f"/tmp/oneknife-weak-{port}", args.url)
        print(f"[weak] 第 {i + 1} 轮：{json.dumps(r, ensure_ascii=False)}", flush=True)
        runs.append(r)

    def med(key):
        vals = [r[key] for r in runs if isinstance(r.get(key), (int, float))]
        return round(statistics.median(vals)) if vals else None

    summary = {
        "runs": runs,
        "median": {
            k: med(k)
            for k in ("fcp_ms", "menu_ms", "in_game_ms", "controllable_ms", "first_screen_kb", "menu_js_kb", "menu_requests")
        },
        "all_moved": all(r.get("moved") for r in runs),
    }
    report = write_measurement(
        args.kind,
        summary,
        out=args.out,
        extra_meta={"url": args.url, "rounds": args.rounds, "viewport": "390x844", "network": "4G 150ms/1.6Mbps"},
    )
    print("[weak] SUMMARY " + json.dumps(summary["median"], ensure_ascii=False), flush=True)
    print(f"[weak] 报告：{report}", flush=True)


if __name__ == "__main__":
    main()
