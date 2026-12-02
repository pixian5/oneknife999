#!/usr/bin/env python3
"""冷启动到主菜单耗时测量（0.10.25 起带 performance.mark 分段）。

口径：从 navigationStart（performance.now() 的 0 点）到 #classOptions 里出现第一张
职业卡（.class-option）为止，单位 ms。每次用全新 profile（冷缓存），跑 3 轮取中位数。
分段：HTML → 首个业务 JS（config.js）→ main.js 正文 → 职业卡可交互 → 第一个游戏帧。

跑法：
    python3 tools/measure_cold_start.py            # 默认打 4174（本地静态服务）
输出：dist/measure/<版本>-<时间戳>/cold-start.json（保留最近 10 份，见 measure_common.py）
"""
import argparse
import json
import os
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
window.__coldStart = null;
window.__coldStartMark = null;
(() => {
  const done = () => {
    if (window.__coldStart !== null) return;
    const card = document.querySelector('#classOptions .class-option');
    if (!card) return;
    // 0.10.26：MutationObserver 在职业卡插入的同一轮微任务后触发，
    // 不再像 30ms 轮询那样把 Chrome 后台定时器节流算进冷启动。
    window.__coldStart = Math.round(performance.now());
    const mark = performance.getEntriesByName('boot:interactive')[0];
    window.__coldStartMark = mark ? Math.round(mark.startTime) : null;
  };
  const observer = new MutationObserver(done);
  // document 在 document-start 已存在；documentElement 可能还没建，直接观察 document。
  observer.observe(document, { childList: true, subtree: true });
  // 兜底：极端情况下观察器未覆盖（例如 documentElement 尚未建立）时仍能测到。
  const timer = setInterval(() => {
    done();
    if (window.__coldStart !== null) {
      clearInterval(timer);
      observer.disconnect();
    }
  }, 30);
})();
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


def _marks(port_cli):
    """读取 performance.mark；旧版本没有 mark 时返回空 dict。"""
    raw = port_cli.call(
        "Runtime.evaluate",
        expression="JSON.stringify(Object.fromEntries(performance.getEntriesByType('mark').map(e=>[e.name,Math.round(e.startTime*10)/10])))",
        returnByValue=True,
    ).get("result", {}).get("value")
    try:
        return json.loads(raw) if raw else {}
    except json.JSONDecodeError:
        return {}


def _segments(marks, card_ms):
    """把 mark 转成可读分段；缺 mark 的段为 None。"""
    def at(name):
        value = marks.get(name)
        return value if isinstance(value, (int, float)) else None

    html = at("boot:html")
    first_js = at("boot:first-js")
    main_body = at("boot:main-body")
    interactive = at("boot:interactive")
    first_frame = at("boot:first-frame")

    def diff(a, b):
        return round(b - a, 1) if a is not None and b is not None else None

    return {
        "html_to_first_js": diff(html, first_js),
        "first_js_to_main_body": diff(first_js, main_body),
        "main_body_to_interactive": diff(main_body, interactive),
        "interactive_to_first_frame": diff(interactive, first_frame),
        "html_to_interactive": diff(html, interactive),
        "card_to_first_frame": round(first_frame - card_ms, 1) if first_frame is not None and card_ms else None,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="http://127.0.0.1:4174/?e2e=1")
    ap.add_argument("--rounds", type=int, default=3)
    ap.add_argument("--port", type=int, default=9340)
    ap.add_argument("--out", default=None, help="兼容旧路径；默认 dist/measure/<版本>-<时间戳>/cold-start.json")
    ap.add_argument("--kind", default="cold-start", help="报告文件名前缀")
    ap.add_argument("--warmup-ms", type=int, default=0, help="导航前等待浏览器进程稳定的毫秒数；应用缓存仍为冷")
    args = ap.parse_args()

    try:
        with urllib.request.urlopen("http://127.0.0.1:4174/main.js", timeout=5) as resp:
            if resp.status != 200:
                raise SystemExit("4174 静态服务异常")
    except Exception as exc:  # noqa: BLE001
        raise SystemExit(f"4174 没有服务：{exc}")

    samples = []
    runs = []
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
        if args.warmup_ms > 0:
            time.sleep(args.warmup_ms / 1000)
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
        marks = _marks(cli) if value else {}
        chrome.terminate()
        subprocess.run(["sleep", "1"], check=False)
        print(f"[cold] 第 {i + 1} 轮：{value} ms", flush=True)
        print(f"[cold] 分段：{json.dumps(_segments(marks, value), ensure_ascii=False)}", flush=True)
        samples.append(value)
        runs.append(
            {
                "card_ms": value,
                "interactive_ms": marks.get("boot:interactive"),
                "marks": marks,
                "segments": _segments(marks, value)
            }
        )

    ok = [s for s in samples if isinstance(s, int) and s > 0]
    if len(ok) != args.rounds:
        raise SystemExit(f"有轮次没测到：{samples}")
    ok_sorted = sorted(ok)
    median = ok_sorted[len(ok_sorted) // 2] if len(ok_sorted) % 2 else (ok_sorted[len(ok_sorted) // 2 - 1] + ok_sorted[len(ok_sorted) // 2]) // 2
    segment_medians = {}
    for key in runs[0]["segments"] if runs else []:
        vals = [r["segments"].get(key) for r in runs if isinstance(r["segments"].get(key), (int, float))]
        segment_medians[key] = round(sorted(vals)[len(vals) // 2], 1) if vals else None
    interactive_values = [r["interactive_ms"] for r in runs if isinstance(r.get("interactive_ms"), (int, float))]
    interactive_median = (
        round(statistics.median(interactive_values)) if interactive_values else None
    )
    payload = {
        "samples": samples,
        "median_ms": median,
        "interactive_median_ms": interactive_median,
        "runs": runs,
        "segment_medians": segment_medians
    }
    report = write_measurement(args.kind, payload, out=args.out, extra_meta={"url": args.url, "rounds": args.rounds})
    print(
        "[cold] SUMMARY "
        + json.dumps(
            {"median_ms": median, "interactive_median_ms": interactive_median, "segment_medians": segment_medians},
            ensure_ascii=False,
        ),
        flush=True,
    )
    print(f"[cold] 报告：{report}", flush=True)


if __name__ == "__main__":
    main()
