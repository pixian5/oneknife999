#!/usr/bin/env python3
"""冷启动到主菜单耗时测量（0.10.22 打包路径）。

口径：从 navigationStart（performance.now() 的 0 点）到 #classOptions 里出现第一张
职业卡（.class-option）为止，单位 ms。每次用全新 profile（冷缓存），跑 3 轮取中位数。

跑法：
    python3 tools/measure_cold_start.py            # 默认打 4174（APK 解包后的静态服务）
"""
import argparse
import json
import os
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

import websocket

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))

DEFAULT_CHROME = "/opt/vm/preinstall/ms-playwright/chromium-1169/chrome-linux/chrome"

PROBE = """
window.__coldStart = null;
window.__coldStartFirstPaint = null;
const started = performance.now();
const timer = setInterval(() => {
  const card = document.querySelector('#classOptions .class-option');
  if (card) {
    window.__coldStart = Math.round(performance.now());
    window.__coldStartFirstPaint = Math.round(started);
    clearInterval(timer);
  }
}, 30);
"""


def launch(port, profile):
    chrome = os.environ.get("ONEKNIFE_CHROMIUM_PATH", DEFAULT_CHROME)
    args = [
        chrome,
        "--headless=new",
        f"--remote-debugging-port={port}",
        f"--user-data-dir={profile}",
        "--window-size=1920,1132",
        "--force-device-scale-factor=0.5",
        "--no-first-run",
        "--disable-gpu",
        "--mute-audio",
        "--remote-allow-origins=*",
        "about:blank",
    ]
    return subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)


class Cdp:
    """极简 CDP 客户端：直接连第一个 page target，避开 local_cdp 只认 4174 页面的限制。"""

    def __init__(self, port):
        pages = json.loads(urllib.request.urlopen(f"http://127.0.0.1:{port}/json/list", timeout=5).read())
        page = next(p for p in pages if p.get("type") == "page")
        self.ws = websocket.create_connection(page["webSocketDebuggerUrl"], timeout=15, origin="http://127.0.0.1")
        self.seq = 0

    def call(self, method, **params):
        self.seq += 1
        self.ws.send(json.dumps({"id": self.seq, "method": method, "params": params}))
        while True:
            msg = json.loads(self.ws.recv())
            if msg.get("id") == self.seq:
                if "error" in msg:
                    raise RuntimeError(msg["error"])
                return msg.get("result", {})


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="http://127.0.0.1:4174/?e2e=1")
    ap.add_argument("--rounds", type=int, default=3)
    ap.add_argument("--port", type=int, default=9340)
    args = ap.parse_args()

    try:
        with urllib.request.urlopen("http://127.0.0.1:4174/src/main.js", timeout=5) as resp:
            if resp.status != 200:
                raise SystemExit("4174 静态服务异常")
    except Exception as exc:  # noqa: BLE001
        raise SystemExit(f"4174 没有服务：{exc}")

    samples = []
    for i in range(args.rounds):
        port = args.port + i
        profile = f"/tmp/oneknife-cold-{port}"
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
                    raise SystemExit(f"第 {i + 1} 轮 CDP 连接超时")
                time.sleep(0.5)

        cli.call("Page.enable")
        cli.call("Page.addScriptToEvaluateOnNewDocument", source=PROBE)
        cli.call("Page.navigate", url=args.url)
        value = None
        deadline = time.time() + 45
        while time.time() < deadline:
            try:
                res = cli.call(
                    "Runtime.evaluate",
                    expression="window.__coldStart === null ? null : window.__coldStart",
                    returnByValue=True,
                )
                value = res.get("result", {}).get("value")
            except Exception:
                value = None
            if value:
                break
            time.sleep(0.2)
        chrome.terminate()
        subprocess.run(["sleep", "1"], check=False)
        print(f"[cold] 第 {i + 1} 轮：{value} ms", flush=True)
        samples.append(value)

    ok = [s for s in samples if isinstance(s, int) and s > 0]
    if len(ok) != args.rounds:
        raise SystemExit(f"有轮次没测到：{samples}")
    ok_sorted = sorted(ok)
    median = ok_sorted[len(ok_sorted) // 2] if len(ok_sorted) % 2 else (ok_sorted[len(ok_sorted) // 2 - 1] + ok_sorted[len(ok_sorted) // 2]) // 2
    payload = {"samples": samples, "median_ms": median}
    out = ROOT / "dist/cold-start-0.10.23.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    print("[cold] SUMMARY " + json.dumps(payload, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
