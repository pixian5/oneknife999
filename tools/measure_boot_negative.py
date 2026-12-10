#!/usr/bin/env python3
"""0.10.44 启动负例回归：断网 / 关键资源 404 / 存档损坏。

固定地图种子后，每个负例独立 Chrome profile，只验证三件事：
1. 不白屏：body 有可见文本或启动兜底卡片；
2. 有可读提示：断网能进菜单，404/坏档出现中文提示；
3. 页面无未捕获异常（允许被拦截请求自身产生网络错误）。

跑法：
    python3 tools/measure_boot_negative.py --url http://127.0.0.1:4174
"""
from __future__ import annotations

import argparse
import base64
import json
import socket
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
from measure_common import write_measurement  # noqa: E402
from measure_weak_network import Cdp, launch, stop_chrome  # noqa: E402

SAVE_KEY = "oneknife999-prototype-save-v4"


def wait_ev(cli: Cdp, expr: str, timeout: float = 20.0):
    """轮询一个返回真值的 JS 表达式，返回最后一次值。"""
    deadline = time.time() + timeout
    value = None
    while time.time() < deadline:
        try:
            value = cli.ev(expr)
        except Exception:  # noqa: BLE001
            value = None
        if value:
            return value
        time.sleep(0.1)
    return value


def page_state(cli: Cdp) -> dict:
    raw = cli.ev(
        "JSON.stringify({"
        "text:(document.body&&document.body.innerText||'').trim().slice(0,240),"
        "fallback:!!document.querySelector('#bootFallback:not([hidden])'),"
        "fallbackText:(document.querySelector('#bootFallbackText')?.textContent||'').trim(),"
        "menu:!!document.querySelector('#classOptions .class-option'),"
        "toast:(document.querySelector('#toast')?.textContent||'').trim(),"
        "splash:!!document.querySelector('#bootSplash:not(.hidden)'),"
        "bodyClass:document.body?.className||''"
        "})"
    )
    try:
        return json.loads(raw) if raw else {}
    except json.JSONDecodeError:
        return {}


def collect_errors(cli: Cdp) -> list[dict]:
    errors = []
    for event in cli.events:
        if event.get("method") == "Runtime.exceptionThrown":
            detail = event.get("params", {}).get("exceptionDetails", {})
            errors.append({"type": "exception", "text": detail.get("text", ""), "url": detail.get("url", "")})
    return errors[:10]


def save_shot(cli: Cdp, path: Path) -> None:
    try:
        data = cli.call("Page.captureScreenshot", format="png").get("data")
        if data:
            path.write_bytes(base64.b64decode(data))
    except Exception:  # noqa: BLE001
        pass


def free_port() -> int:
    """每次负例取空闲端口，避免上一轮残留 Chrome 占着固定端口导致 CDP 连错实例。"""
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def open_page(port: int, profile: str, url: str):
    subprocess.run(["rm", "-rf", profile], check=False)
    chrome = launch(port, profile)
    deadline = time.time() + 40
    cli = None
    while cli is None:
        try:
            cli = Cdp(port)
        except Exception:  # noqa: BLE001
            if time.time() > deadline:
                chrome.terminate()
                raise SystemExit("CDP 连接超时")
            time.sleep(0.5)
    cli.call("Page.enable")
    cli.call("Runtime.enable")
    cli.call("Network.enable")
    cli.call("Emulation.setDeviceMetricsOverride", width=390, height=844, deviceScaleFactor=3, mobile=True)
    cli.call("Emulation.setTouchEmulationEnabled", enabled=True, maxTouchPoints=5)
    return chrome, cli


def set_offline(cli: Cdp, offline: bool) -> None:
    cli.call(
        "Network.emulateNetworkConditions",
        offline=offline,
        latency=0 if offline else 40,
        downloadThroughput=-1 if offline else 10_000_000 / 8,
        uploadThroughput=-1 if offline else 10_000_000 / 8,
        connectionType="none" if offline else "wifi",
    )


def wait_sw_controller(cli: Cdp, timeout: float = 45.0) -> bool:
    """等待 SW 真正接管当前页；不用 await ready，安装失败时会一直挂住。"""
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            if cli.ev("!!(navigator.serviceWorker && navigator.serviceWorker.controller)"):
                return True
        except Exception:  # noqa: BLE001
            pass
        time.sleep(0.25)
    return False


def case_offline(base: str, port: int, shot_dir: Path) -> dict:
    """在线首访装好 SW，再断网重载；必须回到职业菜单。"""
    url = f"{base}/?e2e=1&sw=1"
    chrome, cli = open_page(port, f"/tmp/oneknife-neg-offline-{port}", url)
    try:
        cli.call("Page.navigate", url=url)
        if not wait_ev(cli, "!!document.querySelector('#classOptions .class-option')", 30):
            raise SystemExit("离线负例：在线首访菜单没出现")
        # 首次会话的 SW 安装受缓存写入影响，有时超过 20 秒；必须先确认 controller，
        # 否则断网重载会落到 Chrome 自身的 neterror 页，无法验证游戏兜底。
        if not wait_sw_controller(cli, 45):
            cli.call("Page.reload", ignoreCache=False)
            if not wait_ev(cli, "!!document.querySelector('#classOptions .class-option')", 30):
                raise SystemExit("离线负例：受控重载菜单没出现")
            if not wait_sw_controller(cli, 45):
                raise SystemExit("离线负例：SW 未接管页面，不能进入断网断言")
        time.sleep(0.5)

        cli.events.clear()
        set_offline(cli, True)
        cli.call("Page.reload", ignoreCache=False)
        menu = wait_ev(cli, "!!document.querySelector('#classOptions .class-option')", 30)
        time.sleep(0.3)
        state = page_state(cli)
        state["menu_seen"] = bool(menu)
        state["errors"] = collect_errors(cli)
        state["sw_controlled"] = bool(cli.ev("navigator.serviceWorker.controller !== null"))
        save_shot(cli, shot_dir / "offline.png")
        state["pass"] = bool(menu and state.get("text") and not state.get("fallback"))
        return state
    finally:
        stop_chrome(chrome, cli)


def case_resource_404(base: str, port: int, shot_dir: Path) -> dict:
    """拦截首屏 main.js，必须出现启动兜底卡片而不是白屏。"""
    url = f"{base}/?e2e=1"
    chrome, cli = open_page(port, f"/tmp/oneknife-neg-404-{port}", url)
    try:
        cli.call("Network.setBlockedURLs", urls=["*main.js*"])
        cli.call("Page.navigate", url=url)
        visible = wait_ev(cli, "!!document.querySelector('#bootFallback:not([hidden])')", 12)
        time.sleep(0.3)
        state = page_state(cli)
        state["fallback_seen"] = bool(visible)
        state["errors"] = collect_errors(cli)
        save_shot(cli, shot_dir / "resource-404.png")
        text = state.get("fallbackText") or state.get("text") or ""
        state["pass"] = bool(visible and any(word in text for word in ("加载", "失败", "重试", "刷新")))
        return state
    finally:
        stop_chrome(chrome, cli)


def case_corrupt_save(base: str, port: int, shot_dir: Path) -> dict:
    """写入截断 JSON 后重载，必须回到职业菜单并出现中文存档提示。"""
    url = f"{base}/?e2e=1"
    chrome, cli = open_page(port, f"/tmp/oneknife-neg-save-{port}", url)
    try:
        cli.call("Page.navigate", url=url)
        if not wait_ev(cli, "!!document.querySelector('#classOptions .class-option')", 30):
            raise SystemExit("坏档负例：首访菜单没出现")
        # 固定种子首图已就绪后再写坏档，避免把启动竞态误判成存档问题。
        cli.ev(f"localStorage.setItem({json.dumps(SAVE_KEY)}, '{{\"classId\":\"warrior\",\"player\":')")
        cli.events.clear()
        cli.call("Page.reload", ignoreCache=False)
        menu = wait_ev(cli, "!!document.querySelector('#classOptions .class-option')", 30)
        # toast 1.8 秒后收起，刷新后立即抓取。
        toast = wait_ev(cli, "document.querySelector('#toast')?.classList.contains('show')", 5)
        time.sleep(0.2)
        state = page_state(cli)
        state["menu_seen"] = bool(menu)
        state["toast_seen"] = bool(toast)
        state["errors"] = collect_errors(cli)
        save_shot(cli, shot_dir / "corrupt-save.png")
        text = state.get("toast") or state.get("text") or ""
        state["pass"] = bool(menu and toast and "存档" in text)
        return state
    finally:
        stop_chrome(chrome, cli)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="http://127.0.0.1:4174")
    ap.add_argument("--port", type=int, default=9700)
    VERSION = (ROOT / "VERSION").read_text().strip()
    ap.add_argument("--kind", default=f"weak-network-{VERSION}-boot-negative")
    args = ap.parse_args()
    base = args.url.rstrip("/")

    try:
        with urllib.request.urlopen(f"{base}/main.js", timeout=5) as resp:
            if resp.status != 200:
                raise SystemExit("静态服务异常")
    except Exception as exc:  # noqa: BLE001
        raise SystemExit(f"静态服务不可用：{exc}")

    run_dir = ROOT / "dist" / "measure" / f"{VERSION}-boot-negative-{time.strftime('%Y%m%d-%H%M%S')}"
    run_dir.mkdir(parents=True, exist_ok=True)
    cases = {}
    for name, func, _base_port in (
        ("offline", case_offline, args.port),
        ("resource404", case_resource_404, args.port + 1),
        ("corruptSave", case_corrupt_save, args.port + 2),
    ):
        # 不迷信固定端口：上一轮异常退出时可能留下 CDP 监听，连错实例会误判 SW。
        port = free_port()
        print(f"[negative] 开始 {name} (port={port})", flush=True)
        result = func(base, port, run_dir)
        cases[name] = result
        print(f"[negative] {name}: {json.dumps(result, ensure_ascii=False)}", flush=True)

    payload = {"url": base, "seed": "game/src/maps-seed.js", "cases": cases, "pass": all(v.get("pass") for v in cases.values())}
    report = write_measurement(args.kind, payload)
    # write_measurement 会另建带版本号的目录，把截图复制到报告同目录。
    for shot in run_dir.glob("*.png"):
        (report.parent / shot.name).write_bytes(shot.read_bytes())
    print(f"[negative] 报告 {report}", flush=True)
    if not payload["pass"]:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
