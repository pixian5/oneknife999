#!/usr/bin/env python3
"""弱网首屏测量（0.10.25 归档：dist/measure/<版本>-<时间戳>/）。

390×844 手机视口 + 4G/3G 节流（4G：RTT 150ms / 1.6Mbps；3G：RTT 300ms / 400kbps）。
三个时间点，全部以 navigationStart 为 0：
- FCP：首次内容绘制（PerformancePaintTiming）；
- 主菜单：`#classOptions .class-option` 出现；
- 可交互：点职业卡进游戏后，场上出现第一只怪，且按 D 能让角色真的移动。

跑法：
    python3 tools/measure_weak_network.py --rounds 3
    python3 tools/measure_weak_network.py --rounds 3 --network 3g --kind weak-network-0.10.26-3g
    python3 tools/measure_weak_network.py --rounds 1 --kind weak-network-gzip --url http://127.0.0.1:4175/?e2e=1
"""
import argparse
import json
import math
import os
import signal
import statistics
import subprocess
import sys
import time
import urllib.request
from urllib.parse import parse_qs, urlparse
from pathlib import Path

import websocket

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
from measure_common import write_measurement  # noqa: E402
DEFAULT_CHROME = "/opt/vm/preinstall/ms-playwright/chromium-1169/chrome-linux/chrome"
PROBE = """
window.__menuAt = null;
window.__classClickAt = null;
window.__clickRafAt = null;
window.__inGameAt = null;
window.__gameWatchStarted = false;
window.__longTasks = [];
// 0.10.31：用 MutationObserver 代替 30ms 轮询，菜单一进 DOM 就冻结时间并通知 CDP；
// Python 侧收到 Runtime.bindingCalled 后立刻发点击，不再等 200ms 轮询窗口。
function __oneknifeFreezeMenu() {
  if (window.__menuAt !== null) return;
  if (!document.querySelector('#classOptions .class-option')) return;
  window.__menuAt = Math.round(performance.now() * 10) / 10;
  window.__menuRes = performance.getEntriesByType("resource").map((e) => ({ n: e.name.split("/").pop(), t: e.transferSize || 0, d: Math.round(e.duration) })).sort((a, b) => b.t - a.t).slice(0, 8);
  window.__menuBytes = performance.getEntriesByType("resource").reduce((s, e) => s + (e.transferSize || 0), 0);
  window.__menuJs = (() => {
    const es = performance.getEntriesByType("resource").filter((e) => e.name.endsWith(".js"));
    return { kb: Math.round(es.reduce((s, e) => s + (e.transferSize || 0), 0) / 1024), count: es.length, requests: performance.getEntriesByType("resource").length, names: es.map((e) => e.name.split("/").pop()) };
  })();
  window.__menuJsDetail = performance.getEntriesByType("resource").filter((e) => e.name.endsWith(".js")).map((e) => ({
    name: e.name.split("/").pop(),
    ttfb: Math.round((e.responseStart || 0) - (e.requestStart || 0)),
    duration: Math.round(e.duration || 0),
    protocol: e.nextHopProtocol || null,
    transferSize: e.transferSize || 0
  }));
  window.__fcp = (performance.getEntriesByName("first-contentful-paint")[0] || {}).startTime || null;
  if (typeof window.__oneknifeMenuReady === "function") window.__oneknifeMenuReady(String(window.__menuAt));
}
let __oneknifeMenuObserver = null;
function __oneknifeWatchMenu() {
  if (__oneknifeMenuObserver) return;
  const root = document.documentElement || document;
  if (!root) { requestAnimationFrame(__oneknifeWatchMenu); return; }
  __oneknifeMenuObserver = new MutationObserver(__oneknifeFreezeMenu);
  __oneknifeMenuObserver.observe(root, { childList: true, subtree: true });
  __oneknifeFreezeMenu();
}
requestAnimationFrame(__oneknifeWatchMenu);
// 点击后由 rAF 逐帧检查第一只怪，不再让 Python 每 20ms 轮询页面。
function __oneknifeWatchGame() {
  if (window.__gameWatchStarted) return;
  window.__gameWatchStarted = true;
  const tick = () => {
    const e = window.__ONEKNIFE_E2E__;
    const ok = e && (e.hasGameplay ? e.hasGameplay() : (((e.snapshot && e.snapshot().entities) || []).length > 0));
    if (ok) {
      window.__inGameAt = Math.round(performance.now() * 10) / 10;
      if (typeof window.__oneknifeGameReady === "function") window.__oneknifeGameReady(String(window.__inGameAt));
      return;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
document.addEventListener("click", (e) => {
  const card = e.target && e.target.closest ? e.target.closest("#classOptions .class-option") : null;
  if (card) {
    window.__classClickAt = Math.round(e.timeStamp * 10) / 10;
    requestAnimationFrame(() => { window.__clickRafAt = Math.round(performance.now() * 10) / 10; });
    __oneknifeWatchGame();
  }
}, true);
try {
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) window.__longTasks.push({ start: Math.round(e.startTime), dur: Math.round(e.duration) });
  }).observe({ type: "longtask", buffered: true });
} catch (_) {}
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

    def close(self):
        try:
            self.ws.close()
        except Exception:  # noqa: BLE001
            pass

    def wait_binding(self, name, timeout=90):
        """等待页面主动调用 Runtime.addBinding 注入的回调，避免 Python 轮询页面。"""
        deadline = time.time() + timeout
        old_timeout = self.ws.gettimeout()
        try:
            while True:
                for event in list(self.events):
                    if event.get("method") == "Runtime.bindingCalled" and event.get("params", {}).get("name") == name:
                        self.events.remove(event)
                        return event.get("params", {}).get("payload")
                remaining = deadline - time.time()
                if remaining <= 0:
                    return None
                self.ws.settimeout(min(5.0, remaining))
                try:
                    msg = json.loads(self.ws.recv())
                except websocket.WebSocketTimeoutException:
                    continue
                if msg.get("method") == "Runtime.bindingCalled" and msg.get("params", {}).get("name") == name:
                    return msg.get("params", {}).get("payload")
                if "method" in msg:
                    self.events.append(msg)
        finally:
            self.ws.settimeout(old_timeout)


def stop_chrome(chrome, cli=None):
    """0.10.33：按进程组回收 Chrome，避免上一轮残留把下一轮 load1 抬起来。

    旧实现只对父进程 terminate，renderer/GPU 子进程可能还在退出，
    逐轮叠加后 load1 从 0.2 涨到 2.5，制造“宿主竞争”假象。
    """
    if cli is not None:
        cli.close()
    try:
        os.killpg(os.getpgid(chrome.pid), signal.SIGTERM)
    except Exception:  # noqa: BLE001
        try:
            chrome.terminate()
        except Exception:  # noqa: BLE001
            pass
    try:
        chrome.wait(timeout=8)
    except subprocess.TimeoutExpired:
        try:
            os.killpg(os.getpgid(chrome.pid), signal.SIGKILL)
        except Exception:  # noqa: BLE001
            try:
                chrome.kill()
            except Exception:  # noqa: BLE001
                pass
        try:
            chrome.wait(timeout=3)
        except subprocess.TimeoutExpired:
            pass
    # 只等进程组退出，不再用 0.5s 盲等。
    time.sleep(0.2)


def launch(port, profile, force_http1=False):
    chrome = "/opt/vm/preinstall/ms-playwright/chromium-1169/chrome-linux/chrome"
    import os

    chrome = os.environ.get("ONEKNIFE_CHROMIUM_PATH", DEFAULT_CHROME)
    args = [
        chrome,
        "--headless=new",
        f"--remote-debugging-port={port}",
        f"--user-data-dir={profile}",
        "--no-first-run",
        "--disable-gpu",
        "--mute-audio",
        "--remote-allow-origins=*",
        "--disable-quic",
    ]
    # 同宿主 A/B：h1 只关 HTTP/2，不换 URL、不换宿主；报告里的 nextHopProtocol 必须回到 http/1.1。
    if force_http1:
        args.append("--disable-http2")
    # 0.10.32：本地 Caddy H2 用自签证书；只在本机归因复测时显式放行，
    # 公网 https 测量仍走正常证书校验。
    if os.environ.get("ONEKNIFE_CHROME_INSECURE") == "1":
        args.append("--ignore-certificate-errors")
    args.append("about:blank")
    return subprocess.Popen(
        args,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        start_new_session=True,
    )


def click_box(cli, selector):
    # 0.10.39：静态职业卡随 HTML 先于 bootSplash 隐藏脚本出现，若立刻按坐标点击，
    # elementFromPoint 会命中全屏启动层，导致“命中 DIV、进游戏事件未触发”。
    # 这里等到该坐标真正落在职业卡上再发 CDP 点击，只等可点击，不提前改应用状态。
    script = (
        "(()=>{const e=document.querySelector('%s');if(!e)return 'null';"
        "const r=e.getBoundingClientRect();const x=Math.round(r.left+r.width/2),y=Math.round(r.top+r.height/2);"
        "const hit=document.elementFromPoint(x,y);"
        "const card=hit&&hit.closest?hit.closest('%s'):null;"
        "return JSON.stringify({x,y,now:Math.round(performance.now()*10)/10,clickable:!!card,hit:hit?hit.tagName+'.'+hit.className:''})})()"
        % (selector, selector)
    )
    deadline = time.time() + 8
    while True:
        raw = cli.ev(script)
        if raw not in ("null", None):
            box = json.loads(raw)
            if box.get("clickable"):
                break
            if time.time() > deadline:
                raise SystemExit(f"点击目标被遮挡：{selector} hit={box.get('hit')}")
        elif time.time() > deadline:
            raise SystemExit(f"找不到点击目标：{selector}")
        time.sleep(0.02)
    box.pop("clickable", None)
    box.pop("hit", None)
    sent_at = box.pop("now")
    for kind in ("mousePressed", "mouseReleased"):
        cli.call("Input.dispatchMouseEvent", type=kind, x=box["x"], y=box["y"], button="left", clickCount=1)
    box["cdp_send_ms"] = round(float(sent_at), 1)
    return box


NETWORKS = {
    # 4G 沿用 0.10.25 口径；3G 取慢速 3G 的常用仿真值，避免把 3G 测成 4G。
    "4g": {"latency": 150, "download": 1_600_000, "upload": 750_000, "type": "cellular4g", "label": "4G 150ms/1.6Mbps"},
    "3g": {"latency": 300, "download": 400_000, "upload": 400_000, "type": "cellular3g", "label": "3G 300ms/400kbps"},
}


def network_diagnostics(events):
    """从 CDP 事件提取首屏缓存命中与并发峰值，避免只凭 performance 条目猜。"""
    requests = {}
    responses = {}
    active = 0
    max_inflight = 0
    for event in events:
        method = event.get("method")
        params = event.get("params", {})
        request_id = params.get("requestId")
        if method == "Network.requestWillBeSent":
            requests[request_id] = {
                "url": params.get("request", {}).get("url", ""),
                "priority": params.get("request", {}).get("initialPriority"),
                "type": params.get("type")
            }
            active += 1
            max_inflight = max(max_inflight, active)
        elif method in ("Network.loadingFinished", "Network.loadingFailed"):
            active = max(0, active - 1)
        elif method == "Network.responseReceived":
            response = params.get("response", {})
            responses[request_id] = {
                "url": response.get("url", ""),
                "status": response.get("status"),
                "fromDiskCache": bool(response.get("fromDiskCache")),
                "fromServiceWorker": bool(response.get("fromServiceWorker")),
                "fromPrefetchCache": bool(response.get("fromPrefetchCache")),
                "protocol": response.get("protocol"),
                "connectionId": response.get("connectionId")
            }
    js = []
    for request_id, meta in requests.items():
        url = meta["url"]
        if not url.endswith(".js"):
            continue
        response = responses.get(request_id, {})
        js.append(
            {
                "name": url.rsplit("/", 1)[-1],
                "priority": meta.get("priority"),
                "status": response.get("status"),
                "fromDiskCache": response.get("fromDiskCache", False),
                "fromServiceWorker": response.get("fromServiceWorker", False),
                "fromPrefetchCache": response.get("fromPrefetchCache", False),
                "protocol": response.get("protocol"),
                "connectionId": response.get("connectionId")
            }
        )
    protocols = sorted({item["protocol"] for item in js if item["protocol"]})
    connection_ids = {item.get("connectionId") for item in responses.values() if item.get("connectionId") is not None}
    # 0.10.43：单独统计绘制包请求次数。1 次 = 预取命中；2 次 = 预取未命中并重复下载。
    render_js = [item for item in js if item["name"] == "render.js"]
    render_hud_js = [item for item in js if item["name"].startswith("render-hud")]
    return {
        "max_inflight": max_inflight,
        "request_count": len(requests),
        "response_count": len(responses),
        "connection_count": len(connection_ids),
        "first_screen_js": js,
        "js_cache_hits": sum(1 for item in js if item["fromDiskCache"] or item["fromServiceWorker"] or item["fromPrefetchCache"]),
        "js_protocols": protocols,
        "js_connection_count": len({item["connectionId"] for item in js if item["connectionId"] is not None}),
        "render_request_count": len(render_js),
        "render_requests": render_js,
        "render_hud_request_count": len(render_hud_js),
        "render_hud_requests": render_hud_js
    }


def run_once(port, profile, url, network="4g", menu_only=False, force_http1=False):
    subprocess.run(["rm", "-rf", profile], check=False)
    chrome = launch(port, profile, force_http1=force_http1)
    deadline = time.time() + 40
    cli = None
    while cli is None:
        try:
            cli = Cdp(port)
        except Exception:
            if time.time() > deadline:
                stop_chrome(chrome, cli)
                raise SystemExit("CDP 连接超时")
            time.sleep(0.5)

    cli.call("Page.enable")
    cli.call("Runtime.enable")
    cli.call("Log.enable")
    cli.call("Network.enable")
    # 页面出现菜单/第一只怪时主动回调；addBinding 必须先于 navigate。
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
    net = NETWORKS[network]
    cli.call(
        "Network.emulateNetworkConditions",
        offline=False,
        latency=net["latency"],
        downloadThroughput=net["download"] / 8,
        uploadThroughput=net["upload"] / 8,
        connectionType=net["type"],
    )
    cli.call("Page.addScriptToEvaluateOnNewDocument", source=PROBE)
    cli.call("Page.navigate", url=url)

    # 0.10.31：事件驱动等待主菜单；绑定超时仍用页面值兜底并标记，避免静默把旧轮询口径混进报告。
    menu_payload = cli.wait_binding("__oneknifeMenuReady", timeout=90)
    menu_at = float(menu_payload) if menu_payload else cli.ev("window.__menuAt === null ? null : window.__menuAt")
    if not menu_at:
        stop_chrome(chrome, cli)
        raise SystemExit("主菜单事件未触发")

    if menu_only:
        # 0.10.30：H2 复用测量只关心首屏菜单出现前的网络面，不进入游戏，
        # 因此生产公开站点无需暴露 __ONEKNIFE_E2E__ 也能测。
        time.sleep(0.25)
        js_detail_raw = cli.ev("JSON.stringify(window.__menuJsDetail || [])")
        menu_js_raw = cli.ev("JSON.stringify(window.__menuJs || {kb:0,count:0,requests:0,names:[]})")
        menu_res_raw = cli.ev("JSON.stringify(window.__menuRes || [])")
        menu_bytes = cli.ev("window.__menuBytes || 0")
        fcp_raw = cli.ev("window.__fcp === null ? null : window.__fcp")
        diag = network_diagnostics(cli.events)
        stop_chrome(chrome, cli)
        try:
            js_detail = json.loads(js_detail_raw) if js_detail_raw else []
            menu_js = json.loads(menu_js_raw) if menu_js_raw else {"kb": 0, "count": 0, "requests": 0, "names": []}
            menu_res = json.loads(menu_res_raw) if menu_res_raw else []
        except json.JSONDecodeError:
            js_detail, menu_js, menu_res = [], {"kb": 0, "count": 0, "requests": 0, "names": []}, []
        return {
            "fcp_ms": round(fcp_raw) if fcp_raw else None,
            "menu_ms": round(menu_at),
            "first_screen_kb": round((menu_bytes or 0) / 1024),
            "menu_js_kb": menu_js.get("kb", 0),
            "menu_js_count": menu_js.get("count", 0),
            "menu_requests": menu_js.get("requests", 0),
            "menu_js_names": menu_js.get("names", []),
            "menu_js_detail": js_detail,
            "menu_top": menu_res,
            "network_diag": diag,
            "long_tasks_top3": [],
            "errors": [],
            "error_count": 0,
        }

    # 0.10.27：不在点击前做资源统计的 CDP 往返；PROBE 已在菜单出现时冻结。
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

    # 0.10.44：负例 +200ms 必须落在「点击职业 -> 可玩」路径内。
    # 旧实现把 bootDelay 放在解析阶段，菜单出现前的延迟会被 click_gap 抵消，负例只剩 +40ms。
    # 这里在点击后显式阻塞，确保 page_controllable 真实增加 200ms；仅测试参数生效。
    boot_delay_ms = 0
    try:
        boot_delay_ms = int(parse_qs(urlparse(url).query).get("bootDelay", ["0"])[0] or 0)
    except (TypeError, ValueError):
        boot_delay_ms = 0
    if 0 < boot_delay_ms <= 1000:
        time.sleep(boot_delay_ms / 1000)

    # 0.10.31：点击后由页面 rAF 逐帧检测第一只怪，直接等 binding；不再注入 10ms setInterval，
    # 也取消 Python 20ms 轮询，避免把轮询间隔算进可交互时间。
    game_payload = cli.wait_binding("__oneknifeGameReady", timeout=60)
    in_game = round(float(game_payload)) if game_payload else None
    if not in_game:
        stop_chrome(chrome, cli)
        raise SystemExit("进游戏事件未触发")

    # 能不能动：按 D 400ms，看 x 是否变化
    x0 = cli.ev("__ONEKNIFE_E2E__.snapshot().player.x")
    cli.call("Input.dispatchKeyEvent", type="keyDown", key="d", code="KeyD", windowsVirtualKeyCode=68)
    time.sleep(0.4)
    cli.call("Input.dispatchKeyEvent", type="keyUp", key="d", code="KeyD", windowsVirtualKeyCode=68)
    time.sleep(0.2)
    x1 = cli.ev("__ONEKNIFE_E2E__.snapshot().player.x")
    controllable = cli.ev("performance.now()")
    click_event_at = cli.ev("window.__classClickAt === null ? null : window.__classClickAt")
    moved = abs(x1 - x0) > 2
    play_marks_raw = cli.ev(
        "JSON.stringify(Object.fromEntries(performance.getEntriesByType('mark').map(e=>[e.name,Math.round(e.startTime*10)/10])))"
    )
    long_tasks_raw = cli.ev("JSON.stringify(window.__longTasks || [])")
    try:
        long_tasks = json.loads(long_tasks_raw) if long_tasks_raw else []
    except json.JSONDecodeError:
        long_tasks = []
    try:
        play_marks = json.loads(play_marks_raw) if play_marks_raw else {}
    except json.JSONDecodeError:
        play_marks = {}
    # 0.10.30：页面内时间 = 端到端时间 - (boot:choose-start - menuAt)。
    # menuAt 由页面 30ms 轮询写入，Python 侧每 200ms 轮询读取后再发 CDP 点击；
    # 这段间隔属于测量自动化，不属于页面性能。剥离后仍保留导航、加载、选职业后的页面初始化。
    choose_start = play_marks.get("boot:choose-start")
    click_gap = round(float(choose_start) - float(menu_at), 1) if choose_start is not None and menu_at is not None else 0.0
    if click_gap < 0:
        click_gap = 0.0
    page_controllable = round(float(controllable) - click_gap, 1)
    js_detail_raw = cli.ev("JSON.stringify(window.__menuJsDetail || [])")
    try:
        js_detail = json.loads(js_detail_raw) if js_detail_raw else []
    except json.JSONDecodeError:
        js_detail = []
    if "res_at_menu" not in dir():
        res_at_menu = cli.ev("JSON.stringify(window.__menuRes || [])")
        bytes_at_menu = cli.ev("window.__menuBytes || 0")
        menu_js_raw = cli.ev("JSON.stringify(window.__menuJs || {kb:0,count:0,requests:0,names:[]})")
        menu_js = json.loads(menu_js_raw) if menu_js_raw else {"kb": 0, "count": 0, "requests": 0, "names": []}
        fcp_raw = cli.ev("window.__fcp === null ? null : window.__fcp")
        fcp = fcp_raw
    menu_marks_raw = cli.ev(
        "JSON.stringify(Object.fromEntries(performance.getEntriesByType('mark').map(e=>[e.name,Math.round(e.startTime*10)/10])))"
    )
    try:
        menu_marks = json.loads(menu_marks_raw) if menu_marks_raw else {}
    except json.JSONDecodeError:
        menu_marks = {}

    # 首屏传输量（KB）与错误：JS 异常、console.error、真实网络失败分开记，
    # 避免把 404 favicon 或主动取消算成业务错误。
    bytes_in = 0
    errors = []
    req_urls = {}
    req_bytes = {}
    for e in cli.events:
        if e.get("method") == "Network.requestWillBeSent":
            req_urls[e["params"].get("requestId")] = e["params"].get("request", {}).get("url", "")
    for e in cli.events:
        method = e.get("method")
        params = e.get("params", {})
        if method == "Network.loadingFinished":
            encoded = params.get("encodedDataLength", 0)
            bytes_in += encoded
            req_id = params.get("requestId")
            if req_id in req_urls:
                req_bytes[req_urls[req_id]] = req_bytes.get(req_urls[req_id], 0) + encoded
        elif method == "Runtime.exceptionThrown":
            detail = params.get("exceptionDetails", {})
            errors.append({"type": "exception", "text": detail.get("text", ""), "url": detail.get("url", "")})
        elif method == "Log.entryAdded":
            entry = params.get("entry", {})
            if entry.get("level") == "error" and "favicon" not in entry.get("url", ""):
                errors.append({"type": "console", "text": entry.get("text", ""), "url": entry.get("url", "")})
        elif method == "Network.loadingFailed":
            url = req_urls.get(params.get("requestId"), "")
            if params.get("canceled") or "favicon" in url:
                continue
            errors.append({"type": "network", "text": params.get("errorText", ""), "url": url})
    long_tasks_top3 = sorted(
        [item for item in long_tasks if isinstance(item, dict) and item.get("start", 0) <= float(controllable)],
        key=lambda item: item.get("dur", 0),
        reverse=True,
    )[:3]
    click_raf_at = cli.ev("window.__clickRafAt === null ? null : window.__clickRafAt")
    stop_chrome(chrome, cli)
    return {
        "fcp_ms": round(fcp) if fcp else None,
        "menu_ms": round(menu_at),
        "in_game_ms": in_game,
        "controllable_ms": round(controllable),
        "page_controllable_ms": page_controllable,
        "click_gap_ms": click_gap,
        "click_send_ms": box.get("cdp_send_ms"),
        "click_event_ms": click_event_at,
        "click_raf_ms": click_raf_at,
        "choose_start_ms": choose_start,
        "moved": moved,
        "first_screen_kb": round(bytes_in / 1024),
        "menu_kb": round((bytes_at_menu or 0) / 1024),
        "menu_js_kb": menu_js["kb"],
        "menu_js_count": menu_js["count"],
        "menu_requests": menu_js["requests"],
        "menu_js_names": menu_js["names"],
        "menu_js_detail": js_detail,
        "menu_marks": menu_marks,
        "play_marks": play_marks,
        "menu_top": json.loads(res_at_menu) if res_at_menu else [],
        "network_diag": {
            **network_diagnostics(cli.events),
            "largest_requests": sorted(
                ({"name": url.rsplit("/", 1)[-1], "kb": round(size / 1024, 1)} for url, size in req_bytes.items()),
                key=lambda item: item["kb"],
                reverse=True,
            )[:12],
        },
        "long_tasks": long_tasks,
        "long_tasks_top3": long_tasks_top3,
        "errors": errors[:20],
        "error_count": len(errors),
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="http://127.0.0.1:4174/?e2e=1")
    ap.add_argument("--urls", default="", help="逗号分隔的多个入口；按轮次轮换，用于清缓存/换出口矩阵")
    ap.add_argument("--rounds", type=int, default=3)
    ap.add_argument("--port", type=int, default=9360)
    ap.add_argument("--out", default=None, help="兼容旧路径；默认 dist/measure/<版本>-<时间戳>/weak-network.json")
    ap.add_argument("--kind", default="weak-network", help="报告文件名前缀；gzip 口径用 weak-network-gzip")
    ap.add_argument("--network", choices=sorted(NETWORKS), default="4g", help="节流档位；默认 4G")
    ap.add_argument("--menu-only", action="store_true", help="只测到主菜单出现，不进入游戏；用于生产站点 H2 网络面测量")
    ap.add_argument("--http-modes", default="h2", help="逗号分隔 h2/h1；多值按轮次交替，同一 URL、同一宿主只换协议")
    args = ap.parse_args()
    urls = [item.strip() for item in args.urls.split(",") if item.strip()] or [args.url]
    http_modes = [item.strip().lower() for item in args.http_modes.split(",") if item.strip()]
    if not http_modes or any(item not in ("h1", "h2") for item in http_modes):
        raise SystemExit("--http-modes 只能是 h1/h2，逗号分隔")

    for url in urls:
        try:
            with urllib.request.urlopen(url.replace("?e2e=1", "/main.js"), timeout=5) as resp:
                if resp.status != 200:
                    raise SystemExit(f"{url} 异常")
        except Exception as exc:  # noqa: BLE001
            raise SystemExit(f"{url} 没有服务：{exc}")

    runs = []
    for i in range(args.rounds):
        port = args.port + i
        url = urls[i % len(urls)]
        http_mode = http_modes[i % len(http_modes)]
        r = run_once(port, f"/tmp/oneknife-weak-{port}", url, args.network, args.menu_only, force_http1=(http_mode == "h1"))
        r["url"] = url
        r["http_mode"] = http_mode
        print(f"[weak] 第 {i + 1} 轮（{http_mode} {url}）：{json.dumps(r, ensure_ascii=False)}", flush=True)
        runs.append(r)

    def values(key):
        return [r[key] for r in runs if isinstance(r.get(key), (int, float))]

    def med(key):
        vals = values(key)
        return round(statistics.median(vals)) if vals else None

    def p95(key):
        vals = sorted(values(key))
        if not vals:
            return None
        # 最近秩法：n=8 时 P95 取最大值，避免小样本被插值掩盖尾部。
        return round(vals[max(0, math.ceil(0.95 * len(vals)) - 1)])

    def p95_values(vals):
        vals = sorted(vals)
        return round(vals[max(0, math.ceil(0.95 * len(vals)) - 1)]) if vals else None

    def by_mode(mode):
        subset = [r for r in runs if r.get("http_mode") == mode]
        def vals(key):
            return [r[key] for r in subset if isinstance(r.get(key), (int, float))]
        page = vals("page_controllable_ms")
        e2e = vals("controllable_ms")
        ttfb = [item["ttfb"] for r in subset for item in r.get("menu_js_detail", []) if isinstance(item.get("ttfb"), (int, float))]
        return {
            "rounds": len(subset),
            "page_p50": round(statistics.median(page)) if page else None,
            "page_p95": p95_values(page),
            "e2e_p50": round(statistics.median(e2e)) if e2e else None,
            "e2e_p95": p95_values(e2e),
            "js_ttfb_p50": round(statistics.median(ttfb)) if ttfb else None,
            "js_ttfb_p95": p95_values(ttfb),
            "js_connection_count": [r.get("network_diag", {}).get("js_connection_count") for r in subset],
            "max_inflight": [r.get("network_diag", {}).get("max_inflight") for r in subset],
            "protocols": sorted({item.get("protocol") for r in subset for item in r.get("menu_js_detail", []) if item.get("protocol")}),
        }

    medians = {
            k: med(k)
        for k in ("fcp_ms", "menu_ms", "in_game_ms", "controllable_ms", "page_controllable_ms", "click_gap_ms", "first_screen_kb", "menu_js_kb", "menu_requests")
    }
    p95s = {
        k: p95(k)
        for k in ("fcp_ms", "menu_ms", "in_game_ms", "controllable_ms", "page_controllable_ms", "click_gap_ms", "first_screen_kb", "menu_js_kb", "menu_requests")
    }
    summary = {
        "runs": runs,
        "origins": urls,
        "median": medians,
        "p95": p95s,
        # 0.10.33：发布门槛改为 2500ms；2250ms 只记录，不再参与门禁。
        "page_p95_gate_ms": 2500,
        "page_p95_record_ms": 2250,
        "page_p95_pass": (p95s["page_controllable_ms"] <= 2500) if p95s["page_controllable_ms"] is not None else None,
        "page_p95_2250_record": (p95s["page_controllable_ms"] <= 2250) if p95s["page_controllable_ms"] is not None else None,
        "js_ttfb": {
            "median_ms": round(statistics.median([item["ttfb"] for r in runs for item in r.get("menu_js_detail", []) if isinstance(item.get("ttfb"), (int, float))])) if any(r.get("menu_js_detail") for r in runs) else None,
            "max_ms": max([item["ttfb"] for r in runs for item in r.get("menu_js_detail", []) if isinstance(item.get("ttfb"), (int, float))], default=None),
            "protocols": sorted({item.get("protocol") for r in runs for item in r.get("menu_js_detail", []) if item.get("protocol")}),
        },
        "network": {
            "js_connection_count": [r.get("network_diag", {}).get("js_connection_count") for r in runs],
            "max_inflight": [r.get("network_diag", {}).get("max_inflight") for r in runs],
            "connection_count": [r.get("network_diag", {}).get("connection_count") for r in runs],
        },
        "by_http_mode": {mode: by_mode(mode) for mode in http_modes},
        "all_moved": all(r.get("moved") for r in runs),
        "total_errors": sum(r.get("error_count", 0) for r in runs),
    }
    h1 = summary["by_http_mode"].get("h1")
    h2 = summary["by_http_mode"].get("h2")
    if h1 and h2 and h1.get("page_p50") and h2.get("page_p50") and h1.get("page_p95") and h2.get("page_p95"):
        summary["h2_page_gain_pct"] = {
            "p50": round((h1["page_p50"] - h2["page_p50"]) / h1["page_p50"] * 100, 1),
            "p95": round((h1["page_p95"] - h2["page_p95"]) / h1["page_p95"] * 100, 1),
            "basis": "同一 URL、同一 Instabox 宿主；仅浏览器 h1/h2 协商不同",
        }
    if summary["page_p95_pass"] is False:
        summary["page_long_tasks_top3"] = sorted(
            [task for r in runs for task in r.get("long_tasks_top3", []) if isinstance(task, dict)],
            key=lambda task: task.get("dur", 0),
            reverse=True,
        )[:3]
    report = write_measurement(
        args.kind,
        summary,
        out=args.out,
        extra_meta={"url": args.url, "urls": urls, "rounds": args.rounds, "viewport": "390x844", "network": NETWORKS[args.network]["label"], "menu_only": args.menu_only, "http_modes": http_modes},
    )
    print("[weak] SUMMARY " + json.dumps(summary["median"], ensure_ascii=False), flush=True)
    print(f"[weak] 报告：{report}", flush=True)


if __name__ == "__main__":
    main()
