#!/usr/bin/env python3
"""把浏览器拉进指定深渊层（0.10.19 校准用）。

用法：
    python3 tools/boot_abyss.py --floor 321                       # 用 0.10.18 的 F319 入口档改造
    python3 tools/boot_abyss.py --floor 321 --port 9281 --entry <存档.json>
    python3 tools/boot_abyss.py --floor 321 --keep                 # 保留浏览器（连跑时用）

做事：确保 4174 静态服务 → 起无头 Chrome → 注入入口档 → 刷新 → 轮询到 abyss-F{floor}。
入口档必须 abyssBest = abyssFloor = 当前层（否则清层按 T 会跳层）。
"""
import argparse
import json
import os
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
DEFAULT_ENTRY = ROOT / "saves/abyss-runs/20261129-0401-f315-f319-0105/f319-entry.json"
DEFAULT_CHROME = "/opt/vm/preinstall/ms-playwright/chromium-1169/chrome-linux/chrome"
SAVE_KEY = "oneknife999-prototype-save-v4"


def log(msg):
    print(f"[boot] {msg}", flush=True)


def ensure_server():
    url = "http://127.0.0.1:4174/src/maps.js"
    try:
        with urllib.request.urlopen(url, timeout=3) as resp:
            if resp.status == 200:
                return None
    except Exception:
        pass
    log("拉起静态服务 4174")
    proc = subprocess.Popen(
        [sys.executable, "-m", "http.server", "4174", "--directory", str(ROOT / "game")],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        start_new_session=True,
    )
    for _ in range(30):
        time.sleep(0.5)
        try:
            with urllib.request.urlopen(url, timeout=2):
                return proc
        except Exception:
            continue
    raise SystemExit("静态服务启动失败")


def launch_chrome(port, profile):
    chrome = os.environ.get("ONEKNIFE_CHROMIUM_PATH", DEFAULT_CHROME)
    args = [
        chrome, "--headless=new", f"--remote-debugging-port={port}", f"--user-data-dir={profile}",
        "--window-size=1920,1132", "--force-device-scale-factor=0.5", "--no-first-run",
        "--disable-gpu", "--mute-audio", "--remote-allow-origins=*",
        "http://127.0.0.1:4174/?e2e=1",
    ]
    return subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--floor", type=int, required=True)
    ap.add_argument("--port", type=int, default=9280)
    ap.add_argument("--entry", default=str(DEFAULT_ENTRY))
    ap.add_argument("--keep", action="store_true")
    args = ap.parse_args()

    server = ensure_server()
    profile = f"/tmp/oneknife-boot-{args.port}"
    subprocess.run(["rm", "-rf", profile], check=False)
    chrome = launch_chrome(args.port, profile)
    os.environ["ONEKNIFE_CDP_PORT"] = str(args.port)
    import local_cdp as L

    deadline = time.time() + 40
    while True:
        try:
            L.cdp("Runtime.evaluate", expression="1")
            break
        except Exception:
            if time.time() > deadline:
                raise SystemExit("CDP 连接超时")
            time.sleep(1)

    save = json.loads(Path(args.entry).read_text(encoding="utf-8"))
    player = save.setdefault("player", {})
    player["hp"] = player.get("maxHp", 1583)
    player["potion"] = max(1, int(player.get("potion") or 0))
    save["currentMapId"] = f"abyss-F{args.floor}"
    save["abyssBest"] = args.floor
    save["abyssFloor"] = args.floor
    progress = save.setdefault("mapProgress", {})
    for key in [k for k in progress if k.startswith("abyss-")]:
        progress.pop(key)
    progress[f"abyss-F{args.floor}"] = {
        "kills": 0, "need": 5, "bossDefeated": False, "completed": False,
        "rewardClaimed": False, "completionAnnounced": False, "resourceClaimed": False,
        "siteClaimed": False, "echoEarlyDefeated": False, "bossMarksAwarded": False,
        "killAnnounced": False,
    }
    payload = json.dumps(json.dumps(save, ensure_ascii=False))
    L.cdp("Runtime.evaluate", expression=f"localStorage.setItem('{SAVE_KEY}', {payload})")
    L.cdp("Page.reload")
    time.sleep(8)

    target = f"abyss-F{args.floor}"
    snap = None
    for _ in range(15):
        raw = L.cdp("Runtime.evaluate", expression="JSON.stringify(window.__ONEKNIFE_E2E__ ? __ONEKNIFE_E2E__.snapshot() : null)", returnByValue=True)
        value = raw["result"].get("value")
        snap = json.loads(value) if value else None
        if snap and snap.get("currentMapId") == target:
            break
        time.sleep(2)
    if not snap or snap.get("currentMapId") != target:
        raise SystemExit(f"未进入 {target}（当前 {snap and snap.get('currentMapId')}）")
    p = snap.get("player", {})
    log(f"已进入 {target}：hp {p.get('hp')}/{p.get('maxHp')} 药水 {p.get('potion')} 死亡 {p.get('deaths')}")
    if not args.keep:
        chrome.terminate()
    else:
        log(f"浏览器保留在 CDP {args.port}")
    if server:
        log("静态服务留在后台")


if __name__ == "__main__":
    main()
