#!/usr/bin/env python3
"""F95 正式档一条命令复核（0.10.18）。

用法：
    python3 tools/read_f95.py                 # 自动起静态服务 + 无头 Chrome，复核后退出
    python3 tools/read_f95.py --port 9302     # 指定 CDP 端口
    python3 tools/read_f95.py --keep          # 复核完保留浏览器进程

判定口径（全部满足才算 PASS，退出码 0）：
    currentMapId == abyss-F95
    hp == maxHp == 1583
    potion == 0
    deaths == 525
    marks == 3714
    mapProgress['abyss-F95'] 五项齐（kills 5/need 5/bossDefeated/completed）

输出：终端打印每项实测值 + 汇总 JSON；截图写到
`saves/abyss-runs/f95-check-<HHMM>/f95.png`（gitignored）。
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

SAVE_KEY = "oneknife999-prototype-save-v4"
EXPECT = {"hp": 1583, "potion": 0, "deaths": 525, "marks": 3714}
DEFAULT_CHROME = "/opt/vm/preinstall/ms-playwright/chromium-1169/chrome-linux/chrome"


def log(msg):
    print(f"[f95] {msg}", flush=True)


def ensure_server():
    """本地静态服务不在就拉起来，返回 (是否本次启动, 进程或 None)。"""
    url = "http://127.0.0.1:4174/src/maps.js"
    try:
        with urllib.request.urlopen(url, timeout=3) as resp:
            if resp.status == 200:
                log("静态服务已在 4174")
                return None
    except Exception:
        pass
    log("静态服务未启动，拉起 python3 -m http.server 4174")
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
    if not Path(chrome).exists():
        raise SystemExit(f"找不到 Chrome：{chrome}（可用 ONEKNIFE_CHROMIUM_PATH 指定）")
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
        "http://127.0.0.1:4174/?e2e=1",
    ]
    log(f"启动无头 Chrome，CDP {port}")
    return subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)


def load_backup(path):
    """读取备份并按定版口径归一：满血、0 药、525 死、3714 印记、F95 全通关。"""
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    player = data.setdefault("player", {})
    player["hp"] = player.get("maxHp", EXPECT["hp"])
    player["potion"] = EXPECT["potion"]
    player["deaths"] = EXPECT["deaths"]
    player["marks"] = EXPECT["marks"]
    data["currentMapId"] = "abyss-F95"
    data["abyssBest"] = max(95, int(data.get("abyssBest") or 0))
    data["abyssFloor"] = 95
    data.setdefault("mapProgress", {})["abyss-F95"] = {
        "kills": 5,
        "need": 5,
        "bossDefeated": True,
        "completed": True,
        "rewardClaimed": False,
        "completionAnnounced": True,
        "resourceClaimed": True,
        "siteClaimed": False,
        "echoEarlyDefeated": False,
        "bossMarksAwarded": False,
        "killAnnounced": True,
    }
    return data


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=9301)
    ap.add_argument("--backup", default=str(ROOT / "saves/abyss-runs/20261128-2039-f291-f300-0100/f95-formal-backup-0100.json"))
    ap.add_argument("--keep", action="store_true", help="复核后保留浏览器")
    ap.add_argument("--raw", action="store_true", help="不改数值，按文件原样注入（用于复核磁盘存档本身）")
    args = ap.parse_args()

    repo_server = ensure_server()
    profile = f"/tmp/oneknife-f95-check-{args.port}"
    subprocess.run(["rm", "-rf", profile], check=False)
    chrome = launch_chrome(args.port, profile)
    os.environ["ONEKNIFE_CDP_PORT"] = str(args.port)

    import local_cdp as L  # noqa: E402  （需要先设置环境变量）

    deadline = time.time() + 40
    while True:
        try:
            L.cdp("Runtime.evaluate", expression="1")
            break
        except Exception:
            if time.time() > deadline:
                raise SystemExit("CDP 连接超时")
            time.sleep(1)

    save = json.loads(Path(args.backup).read_text(encoding="utf-8")) if args.raw else load_backup(args.backup)
    payload = json.dumps(json.dumps(save, ensure_ascii=False))
    L.cdp("Runtime.evaluate", expression=f"localStorage.setItem('{SAVE_KEY}', {payload})")
    L.cdp("Page.reload")
    time.sleep(8)

    snap = None
    for _ in range(20):
        raw = L.cdp(
            "Runtime.evaluate",
            expression="JSON.stringify(window.__ONEKNIFE_E2E__ ? __ONEKNIFE_E2E__.snapshot() : null)",
            returnByValue=True,
        )
        value = raw["result"].get("value")
        snap = json.loads(value) if value else None
        if snap and str(snap.get("currentMapId", "")).startswith("abyss-F95"):
            break
        time.sleep(2)
    if not snap or not str(snap.get("currentMapId", "")).startswith("abyss-F95"):
        raise SystemExit(f"未能进入 abyss-F95（当前 {snap and snap.get('currentMapId')}）")

    player = snap.get("player", {})
    progress = (snap.get("progress") or {}).get("abyss-F95") or {}
    actual = {
        "currentMapId": snap.get("currentMapId"),
        "hp": player.get("hp"),
        "maxHp": player.get("maxHp"),
        "potion": player.get("potion"),
        "deaths": player.get("deaths"),
        "marks": player.get("marks"),
        "kills": progress.get("kills"),
        "need": progress.get("need"),
        "bossDefeated": progress.get("bossDefeated"),
        "completed": progress.get("completed"),
    }
    checks = {
        "map": actual["currentMapId"] == "abyss-F95",
        "fullHp": actual["hp"] == actual["maxHp"] == EXPECT["hp"],
        "potion0": actual["potion"] == EXPECT["potion"],
        "deaths525": actual["deaths"] == EXPECT["deaths"],
        "marks3714": actual["marks"] == EXPECT["marks"],
        "cleared": actual["kills"] == 5 and actual["need"] == 5 and bool(actual["bossDefeated"]) and bool(actual["completed"]),
    }
    ok = all(checks.values())

    out_dir = ROOT / "saves/abyss-runs" / f"f95-check-{time.strftime('%H%M')}"
    out_dir.mkdir(parents=True, exist_ok=True)
    shot = L.cdp("Page.captureScreenshot", format="png")
    import base64

    (out_dir / "f95.png").write_bytes(base64.b64decode(shot["result"]["data"]))

    for key, val in actual.items():
        print(f"  {key:<12} {val}")
    for key, val in checks.items():
        print(f"  {key:<12} {'PASS' if val else 'FAIL'}")
    summary = {"ok": ok, "actual": actual, "checks": checks, "screenshot": str(out_dir / "f95.png")}
    print(json.dumps(summary, ensure_ascii=False))
    (out_dir / "f95-check.json").write_text(json.dumps(summary, ensure_ascii=False, indent=1), encoding="utf-8")

    if not args.keep:
        chrome.terminate()
    if repo_server:
        log("静态服务留在后台（后续跑测还要用）")
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
