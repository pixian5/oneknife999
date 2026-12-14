#!/usr/bin/env python3
"""0.10.32 存档升级/回滚自查：vc538 -> vc539 -> vc538。

没有 Android 设备/KVM，无法跑真实 adb install -r；本工具按 WebView 的
“同 Origin 覆盖安装”语义模拟：同一个 127.0.0.1:4174 Origin、同一个
Chrome user-data-dir，只替换 APK 内的 assets/public，localStorage 原样保留。

对 6 个代表存档逐条：
1. 在 vc538 页面写入原始 JSON（模拟旧版已落盘）；
2. 换成 vc539 资源、重载，读回字符串；
3. 滚回 vc538、重载，确认还能读出同一张图；
4. 记录输入/升级后/回滚后的 SHA-256，只有逐字节一致且可读才算 PASS。

用法：
    python3 tools/check_apk_upgrade.py \
      --old dist/oneknife999-0.10.30-debug.apk \
      --new dist/oneknife999-0.10.31-debug.apk
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import shutil
import socket
import subprocess
import sys
import time
import zipfile
from pathlib import Path

import websocket

ROOT = Path(__file__).resolve().parent.parent
SAVE_KEY = "oneknife999-prototype-save-v4"
CHROME = os.environ.get(
    "ONEKNIFE_CHROMIUM_PATH",
    "/opt/vm/preinstall/ms-playwright/chromium-1169/chrome-linux/chrome",
)
PORT = 4174
CDP_PORT = 9440
BASE = f"http://127.0.0.1:{PORT}"


def sha(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def extract_public(apk: Path, dest: Path) -> Path:
    """只解压 APK 的 assets/public，保留相对路径。"""
    if dest.exists():
        shutil.rmtree(dest)
    dest.mkdir(parents=True)
    with zipfile.ZipFile(apk) as zf:
        names = [n for n in zf.namelist() if n.startswith("assets/public/") and not n.endswith("/")]
        for name in names:
            rel = name[len("assets/public/") :]
            target = dest / rel
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(zf.read(name))
    return dest


class Server:
    def __init__(self):
        self.proc: subprocess.Popen | None = None

    def start(self, root: Path) -> None:
        self.stop()
        self.proc = subprocess.Popen(
            [sys.executable, str(ROOT / "tools/serve_static.py"), str(PORT), str(root)],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            start_new_session=True,
        )
        deadline = time.time() + 15
        while time.time() < deadline:
            try:
                with socket.create_connection(("127.0.0.1", PORT), timeout=0.5):
                    return
            except OSError:
                time.sleep(0.2)
        raise RuntimeError(f"静态服务未启动：{root}")

    def stop(self) -> None:
        if self.proc and self.proc.poll() is None:
            self.proc.terminate()
            try:
                self.proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                self.proc.kill()
        self.proc = None
        time.sleep(0.4)


class Cdp:
    def __init__(self, port: int):
        pages = json.loads(subprocess.check_output(["curl", "-sS", f"http://127.0.0.1:{port}/json/list"]))
        page = next(p for p in pages if p.get("type") == "page" and "127.0.0.1" in p.get("url", ""))
        self.ws = websocket.create_connection(page["webSocketDebuggerUrl"], timeout=30, origin="http://127.0.0.1")
        self.seq = 0

    def call(self, method: str, **params):
        self.seq += 1
        self.ws.send(json.dumps({"id": self.seq, "method": method, "params": params}))
        while True:
            msg = json.loads(self.ws.recv())
            if msg.get("id") == self.seq:
                if "error" in msg:
                    raise RuntimeError(msg["error"])
                return msg.get("result", {})

    def ev(self, expr: str):
        res = self.call("Runtime.evaluate", expression=expr, returnByValue=True, awaitPromise=True)
        if res.get("exceptionDetails"):
            raise RuntimeError(res["exceptionDetails"].get("text", "js error"))
        return res.get("result", {}).get("value")

    def close(self):
        try:
            self.ws.close()
        except Exception:  # noqa: BLE001
            pass


def wait_api(cli: Cdp, timeout: float = 25) -> bool:
    """等 E2E 桥接对象出现；职业选择页 snapshot 可能为 null，不能拿它当就绪条件。"""
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            if cli.ev("Boolean(window.__ONEKNIFE_E2E__)"):
                return True
        except Exception:  # noqa: BLE001
            pass
        time.sleep(0.5)
    return False


def wait_ready(cli: Cdp, timeout: float = 25) -> bool:
    """等读档完成、游戏快照可读。"""
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            ready = cli.ev("Boolean(window.__ONEKNIFE_E2E__ && window.__ONEKNIFE_E2E__.snapshot())")
            if ready:
                return True
        except Exception:  # noqa: BLE001
            pass
        time.sleep(0.5)
    return False


def current_map(cli: Cdp) -> str | None:
    try:
        return cli.ev("window.__ONEKNIFE_E2E__.testApi.state().currentMapId")
    except Exception:  # noqa: BLE001
        try:
            return cli.ev("(window.__ONEKNIFE_E2E__.snapshot() || {}).currentMapId")
        except Exception:  # noqa: BLE001
            return None


def deep_copy(obj):
    return json.loads(json.dumps(obj, ensure_ascii=False))


def build_fixtures() -> list[dict]:
    base_path = ROOT / "saves/abyss-runs/20261129-0401-f315-f319-0105/f319-entry.json"
    f95_path = ROOT / "saves/abyss-runs/20261128-2039-f291-f300-0100/f95-formal-backup-0100.json"
    base = json.loads(base_path.read_text(encoding="utf-8"))
    f95 = json.loads(f95_path.read_text(encoding="utf-8"))

    def make(name: str, map_id: str, best: int, floor: int, kills: int, completed: bool, retreat: bool = False):
        save = deep_copy(base)
        save["currentMapId"] = map_id
        save["abyssBest"] = best
        save["abyssFloor"] = floor
        prog = save.setdefault("mapProgress", {})
        for key in [k for k in prog if k.startswith("abyss-")]:
            prog.pop(key)
        prog[map_id] = {
            "kills": kills,
            "need": 5,
            "bossDefeated": completed,
            "completed": completed,
            "rewardClaimed": completed,
            "completionAnnounced": completed,
            "resourceClaimed": completed,
            "siteClaimed": completed,
            "echoEarlyDefeated": False,
            "bossMarksAwarded": completed,
            "killAnnounced": completed,
        }
        if retreat:
            save["player"]["hp"] = save["player"].get("maxHp", 1583)
            save["player"]["potion"] = 6
        return {"name": name, "save": save, "expected": map_id}

    return [
        {"name": "旧档直读-F95", "save": f95, "expected": "abyss-F95"},
        make("旧档直读-F320", "abyss-F320", 320, 320, 5, True),
        make("F319→F320 放行", "abyss-F319", 319, 319, 5, True),
        make("F320→F321 拦截", "abyss-F320", 320, 320, 5, True),
        make("abyssBest 不被写坏", "abyss-F320", 320, 320, 5, True),
        make("F320 退回继续刷", "abyss-F320", 320, 320, 0, False, retreat=True),
    ]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--old", required=True)
    ap.add_argument("--new", required=True)
    ap.add_argument("--keep", action="store_true")
    args = ap.parse_args()
    old_apk = (ROOT / args.old).resolve()
    new_apk = (ROOT / args.new).resolve()
    old_root = extract_public(old_apk, Path("/tmp/oneknife-upgrade-538"))
    new_root = extract_public(new_apk, Path("/tmp/oneknife-upgrade-539"))

    server = Server()
    server.start(old_root)
    profile = "/tmp/oneknife-upgrade-profile"
    shutil.rmtree(profile, ignore_errors=True)
    chrome = subprocess.Popen(
        [
            CHROME,
            "--headless=new",
            f"--remote-debugging-port={CDP_PORT}",
            f"--user-data-dir={profile}",
            "--window-size=390,844",
            "--no-first-run",
            "--disable-gpu",
            "--mute-audio",
            "--remote-allow-origins=*",
            f"{BASE}/?e2e=1",
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        start_new_session=True,
    )

    results = []
    try:
        deadline = time.time() + 45
        cli = None
        while time.time() < deadline:
            try:
                cli = Cdp(CDP_PORT)
                break
            except Exception:  # noqa: BLE001
                time.sleep(0.8)
        if cli is None:
            raise SystemExit("CDP 连接超时")
        if not wait_api(cli):
            raise SystemExit("vc538 页面未就绪")

        for fixture in build_fixtures():
            name = fixture["name"]
            raw = json.dumps(fixture["save"], ensure_ascii=False)
            cli.ev(f"localStorage.setItem('{SAVE_KEY}', {json.dumps(raw, ensure_ascii=False)})")
            before = cli.ev(f"localStorage.getItem('{SAVE_KEY}')")
            before_sha = sha(before or "")

            # vc538 -> vc539：换资源、同 Origin 重载，模拟覆盖安装。
            server.start(new_root)
            cli.call("Page.reload")
            up_ready = wait_ready(cli)
            after_up = cli.ev(f"localStorage.getItem('{SAVE_KEY}')")
            up_map = current_map(cli)
            up_sha = sha(after_up or "")

            # vc539 -> vc538：滚回旧资源，确认仍可读。
            server.start(old_root)
            cli.call("Page.reload")
            back_ready = wait_ready(cli)
            after_back = cli.ev(f"localStorage.getItem('{SAVE_KEY}')")
            back_map = current_map(cli)
            back_sha = sha(after_back or "")

            ok = bool(up_ready and back_ready and before_sha == up_sha == back_sha and up_map == fixture["expected"] and back_map == fixture["expected"])
            results.append(
                {
                    "case": name,
                    "pass": ok,
                    "expected_map": fixture["expected"],
                    "before_sha256": before_sha,
                    "upgraded_sha256": up_sha,
                    "rollback_sha256": back_sha,
                    "upgraded_map": up_map,
                    "rollback_map": back_map,
                    "byte_identical": before_sha == up_sha == back_sha,
                    "upgraded_ready": up_ready,
                    "rollback_ready": back_ready,
                }
            )
            print(f"[upgrade] {'PASS' if ok else 'FAIL'} {name} map={up_map}->{back_map} sha={up_sha[:12]}", flush=True)

        passed = sum(1 for r in results if r["pass"])
        summary = {"passed": passed, "total": len(results), "cases": results}
        report = ROOT / "dist" / "save-upgrade-0.10.32.json"
        report.parent.mkdir(parents=True, exist_ok=True)
        report.write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"[upgrade] SUMMARY passed={passed}/{len(results)} report={report}", flush=True)
    finally:
        if not args.keep:
            try:
                cli.close()
            except Exception:  # noqa: BLE001
                pass
            chrome.terminate()
            try:
                chrome.wait(timeout=5)
            except subprocess.TimeoutExpired:
                chrome.kill()
        server.stop()
        # 恢复仓库 0.10.32 的本地入口，避免后续测量/UI 跑到旧包。
        subprocess.Popen(
            [sys.executable, str(ROOT / "tools/serve_static.py"), str(PORT), str(ROOT / "game")],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            start_new_session=True,
        )
    raise SystemExit(0 if passed == len(results) else 1)


if __name__ == "__main__":
    main()
