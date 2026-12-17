#!/usr/bin/env python3
"""触控热区体检（0.10.23）：375 宽手机视口下量普攻/技能/摇杆/返回等按钮的实际命中区。

判定：
- 任一边 < 44px → 不合格；
- 两个不同控件的矩形相交 → 记为重叠（父子包含不算）。

跑法：
    python3 tools/check_touch_targets.py            # 出报告，不改代码
    python3 tools/check_touch_targets.py --assert-clean   # 有不合格就非 0 退出（给 CI/自查用）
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
DEFAULT_CHROME = "/opt/vm/preinstall/ms-playwright/chromium-1169/chrome-linux/chrome"
MIN = 44


class Cdp:
    def __init__(self, port):
        pages = json.loads(urllib.request.urlopen(f"http://127.0.0.1:{port}/json/list", timeout=5).read())
        page = next(p for p in pages if p.get("type") == "page")
        self.ws = websocket.create_connection(page["webSocketDebuggerUrl"], timeout=30, origin="http://127.0.0.1")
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

    def ev(self, expr, await_promise=False):
        res = self.call("Runtime.evaluate", expression=expr, returnByValue=True, awaitPromise=await_promise)
        if res.get("exceptionDetails"):
            raise RuntimeError(res["exceptionDetails"].get("text"))
        return res.get("result", {}).get("value")


MEASURE = """
(() => {
  const out = [];
  const seen = new Set();
  const add = (label, el) => {
    if (!el || seen.has(el)) return;
    const st = getComputedStyle(el);
    if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) === 0) return;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return;
    seen.add(el);
    const b = window.__hitProbe(el);
    // 中心点必须真的能点到自己：被别的元素盖住（toast/面板/遮罩）也算不合格
    const center = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    const blocked =
      center && !(center === el || el.contains(center)) ? center.id || center.className || center.tagName : null;
    out.push({ label, ...b, blocked });
  };
  add('普攻', document.getElementById('normalAttackBtn'));
  document.querySelectorAll('#skillBar .skill-slot, #skillBar [data-skill]').forEach((el, i) => add('技能' + (i + 1), el));
  add('摇杆', document.getElementById('joystickPad'));
  add('药水', document.getElementById('potionBtn'));
  document.querySelectorAll('.top-actions .icon-button').forEach((el, i) => add('顶栏' + (i + 1), el));
  return JSON.stringify(out);
})()
"""


HELPER = """
window.__hitProbe = (el) => {
  const r = el.getBoundingClientRect();
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  const owns = (x, y) => {
    const e = document.elementFromPoint(x, y);
    return !!e && (e === el || el.contains(e));
  };
  let top = cy, bottom = cy, left = cx, right = cx;
  while (top > 0 && owns(cx, top - 1)) top -= 1;
  while (bottom < innerHeight - 1 && owns(cx, bottom + 1)) bottom += 1;
  while (left > 0 && owns(left - 1, cy)) left -= 1;
  while (right < innerWidth - 1 && owns(right + 1, cy)) right += 1;
  return {
    x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height),
    hitX: Math.round(left), hitY: Math.round(top),
    hitW: Math.round(right - left) + 1, hitH: Math.round(bottom - top) + 1
  };
};
"""

def launch(port, profile):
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


def click(cli, x, y):
    for kind in ("mousePressed", "mouseReleased"):
        cli.call("Input.dispatchMouseEvent", type=kind, x=int(x), y=int(y), button="left", clickCount=1)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--width", type=int, default=375)
    ap.add_argument("--height", type=int, default=812)
    ap.add_argument("--port", type=int, default=9370)
    ap.add_argument("--assert-clean", action="store_true")
    # 0.11.72：单档 375 挡不住 320（装备卡只剩 2px 余量的那档）与 390 的回归；
    # --matrix 依次跑三档，任一档有不合格就以非 0 退出。
    ap.add_argument("--matrix", action="store_true")
    ap.add_argument("--url", default="http://127.0.0.1:4174/?e2e=1")
    args = ap.parse_args()

    if args.matrix:
        sizes = [(320, 568, 9370), (375, 812, 9371), (390, 844, 9372)]
        print(f"[touch-matrix] 三档：{' / '.join(f'{w}×{h}' for w, h, _ in sizes)}")
        bad = 0
        for width, height, port in sizes:
            cmd = [sys.executable, str(Path(__file__).resolve()), "--width", str(width), "--height", str(height), "--port", str(port)]
            if args.assert_clean:
                cmd.append("--assert-clean")
            code = subprocess.run(cmd, check=False).returncode
            if code:
                bad += 1
        print(f"[touch-matrix] {'全部合格' if not bad else f'{bad}/{len(sizes)} 档不合格'}")
        raise SystemExit(1 if bad else 0)

    try:
        with urllib.request.urlopen("http://127.0.0.1:4174/main.js", timeout=5):
            pass
    except Exception as exc:  # noqa: BLE001
        raise SystemExit(f"4174 没有服务：{exc}")

    profile = f"/tmp/oneknife-touch-{args.port}"
    subprocess.run(["rm", "-rf", profile], check=False)
    chrome = launch(args.port, profile)
    deadline = time.time() + 40
    cli = None
    while cli is None:
        try:
            cli = Cdp(args.port)
        except Exception:
            if time.time() > deadline:
                chrome.terminate()
                raise SystemExit("CDP 连接超时")
            time.sleep(0.5)

    cli.call("Page.enable")
    cli.call("Runtime.enable")
    cli.call(
        "Emulation.setDeviceMetricsOverride",
        width=args.width,
        height=args.height,
        deviceScaleFactor=3,
        mobile=True,
    )
    cli.call("Emulation.setTouchEmulationEnabled", enabled=True, maxTouchPoints=5)
    cli.call("Page.addScriptToEvaluateOnNewDocument", source=HELPER)
    cli.call("Page.navigate", url=args.url)

    # 主菜单 → 进游戏
    box = None
    deadline = time.time() + 60
    while time.time() < deadline:
        raw = cli.ev(
            "(()=>{const e=document.querySelector('#classOptions .class-option');if(!e)return null;"
            "const r=e.getBoundingClientRect();return JSON.stringify({x:r.left+r.width/2,y:r.top+r.height/2})})()"
        )
        if raw:
            box = json.loads(raw)
            break
        time.sleep(0.3)
    if not box:
        chrome.terminate()
        raise SystemExit("主菜单没出现")
    click(cli, box["x"], box["y"])

    deadline = time.time() + 45
    while time.time() < deadline:
        if cli.ev("window.__ONEKNIFE_E2E__ && !!__ONEKNIFE_E2E__.snapshot()?.entities?.length"):
            break
        time.sleep(0.3)
    time.sleep(1.2)  # 等 HUD 布局稳定

    rows = json.loads(cli.ev(MEASURE))

    # 打开技能面板，量「关闭」按钮（返回类）
    cli.ev("document.getElementById('skillBtn').click()")
    time.sleep(0.4)
    close_rows = json.loads(
        cli.ev(
            "(()=>{const b=document.querySelector('#skillModal [data-close-modal]');if(!b)return '[]';"
            "return JSON.stringify([{label:'返回/关闭',...window.__hitProbe(b)}])})()"
        )
    )
    cli.ev("document.querySelector('#skillModal [data-close-modal]').click()")

    # 传送确认框的「取消（Esc）」：临时取消 hidden 再量（只量不改逻辑）
    cancel_rows = json.loads(
        cli.ev(
            "(()=>{const d=document.getElementById('travelConfirm');const was=d.className;"
            "d.classList.remove('hidden');const b=d.querySelector('[data-travel-cancel]');const p=window.__hitProbe(b);"
            "d.className=was;return JSON.stringify([{label:'取消/返回',...p}])})()"
        )
    )

    modal_rows = [r for r in close_rows + cancel_rows if r["w"] > 0]
    all_rows = rows + modal_rows
    problems = []
    for r in all_rows:
        if r["hitW"] < MIN or r["hitH"] < MIN:
            problems.append(
                {"label": r["label"], "reason": f"命中区 {r['hitW']}×{r['hitH']} < {MIN}×{MIN}", **r}
            )
        if r.get("blocked"):
            problems.append({"label": r["label"], "reason": f"中心点被 {r['blocked']} 遮挡"})

    # 重叠只在同一状态内比较：弹窗控件与 HUD 不会同时出现，跨状态比较是假阳性
    for group in (rows, modal_rows):
        for i in range(len(group)):
            for j in range(i + 1, len(group)):
                a, b = group[i], group[j]
                ox = min(a["hitX"] + a["hitW"], b["hitX"] + b["hitW"]) - max(a["hitX"], b["hitX"])
                oy = min(a["hitY"] + a["hitH"], b["hitY"] + b["hitH"]) - max(a["hitY"], b["hitY"])
                if ox > 0 and oy > 0:
                    problems.append({"label": f"{a['label']}×{b['label']}", "reason": f"命中区重叠 {ox}×{oy}px"})

    payload = {
        "viewport": f"{args.width}×{args.height}",
        "min_px": MIN,
        "controls": all_rows,
        "problems": problems,
        "failed": len(problems),
    }
    out = ROOT / "dist" / f"touch-targets-{args.width}.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")

    print(f"[touch] 视口 {args.width}×{args.height}，共量 {len(all_rows)} 个控件")
    print(f"{'控件':12s} {'视觉 x,y,w,h':>22s} {'命中 x,y,w,h':>22s}")
    for r in all_rows:
        print(
            f"{r['label'][:12]:12s} {r['x']:5d},{r['y']:4d},{r['w']:3d},{r['h']:3d}"
            f"   {r['hitX']:5d},{r['hitY']:4d},{r['hitW']:3d},{r['hitH']:3d}"
        )
    print(f"[touch] 不合格 {len(problems)} 项")
    for p in problems:
        print("  -", p["label"], p["reason"])

    chrome.terminate()
    if args.assert_clean and problems:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
