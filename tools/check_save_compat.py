#!/usr/bin/env python3
"""0.10.22 存档兼容与可玩性自查（打包路径专用）。

跑法：
    python3 tools/check_save_compat.py                 # 默认连 4174（APK 解包后的静态服务）
    python3 tools/check_save_compat.py --port 9333 --url http://127.0.0.1:4174/?e2e=1

做的事：起一个干净 Chrome，逐条喂存档 → 刷新 → 断言。每条输出 PASS/FAIL，
最后打印「通过 n/m」与 JSON 摘要，供交付时直接报数。

注意：必须指向打包后的运行路径（默认 4174 是 /tmp/apkroot/assets/public），
不是仓库里的 game/，否则验的是源码而不是 APK 里的资源。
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
DEFAULT_CHROME = "/opt/vm/preinstall/ms-playwright/chromium-1169/chrome-linux/chrome"
ENTRY_319 = ROOT / "saves/abyss-runs/20261129-0401-f315-f319-0105/f319-entry.json"
F95_SAVE = ROOT / "saves/abyss-runs/20261128-2039-f291-f300-0100/f95-formal-backup-0100.json"

RESULTS = []


def log(msg):
    print(f"[compat] {msg}", flush=True)


def record(name, ok, detail):
    RESULTS.append({"case": name, "pass": bool(ok), "detail": detail})
    log(f"{'PASS' if ok else 'FAIL'} {name} :: {detail}")


def wait_server(url, timeout=30):
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=2) as resp:
                if resp.status == 200:
                    return True
        except Exception:
            time.sleep(1)
    return False


def launch(port, profile, url):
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
        url,
    ]
    return subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=9333)
    ap.add_argument("--url", default="http://127.0.0.1:4174/?e2e=1")
    ap.add_argument("--keep", action="store_true")
    args = ap.parse_args()

    if not wait_server("http://127.0.0.1:4174/main.js", timeout=8):
        raise SystemExit("4174 没有服务，先解包 APK 并起静态服务（见 README 打包段）")

    profile = f"/tmp/oneknife-compat-{args.port}"
    subprocess.run(["rm", "-rf", profile], check=False)
    chrome = launch(args.port, profile, args.url)
    os.environ["ONEKNIFE_CDP_PORT"] = str(args.port)
    import local_cdp as L

    deadline = time.time() + 70
    while True:
        try:
            L.cdp("Runtime.evaluate", expression="1")
            break
        except Exception:
            if time.time() > deadline:
                chrome.terminate()
                raise SystemExit("CDP 连接超时")
            time.sleep(1)

    def ev(expr, await_promise=False):
        res = L.cdp("Runtime.evaluate", expression=expr, returnByValue=True, awaitPromise=await_promise)
        if res.get("exceptionDetails"):
            raise RuntimeError(res["exceptionDetails"].get("text", "js error"))
        return res.get("result", {}).get("value")

    def snapshot():
        raw = ev("JSON.stringify(window.__ONEKNIFE_E2E__ ? __ONEKNIFE_E2E__.snapshot() : null)")
        return json.loads(raw) if raw else None

    def abyss():
        """abyssFloor / abyssBest 只在 testApi.state() 里，snapshot() 不暴露。"""
        return json.loads(
            ev(
                "JSON.stringify((()=>{const s=window.__ONEKNIFE_E2E__.testApi.state();"
                "return {floor:s.abyssFloor,best:s.abyssBest,map:s.currentMapId}})())"
            )
        )

    def wait_ready(timeout=25):
        deadline = time.time() + timeout
        while time.time() < deadline:
            snap = snapshot()
            if snap:
                return snap
            time.sleep(1)
        return None

    def load_save(save, settle=6):
        payload = json.dumps(json.dumps(save, ensure_ascii=False))
        ev(f"localStorage.setItem('{SAVE_KEY}', {payload})")
        # 0.10.29：刷新前清 HTTP 缓存。带 if-modified-since 的 304 若缺 Content-Type，
        # Chromium 会把 chunks/maps.js 的动态 import 判失败，表现成“读档回职业选择”。
        # 这里清缓存让每条用例都走完整 200，避免把服务端缓存协商问题误判成存档回归。
        L.cdp("Network.enable")
        L.cdp("Network.clearBrowserCache")
        L.cdp("Page.reload")
        time.sleep(settle)
        return wait_ready()

    base = json.loads(ENTRY_319.read_text(encoding="utf-8"))

    # 1) 0.10.18 时代的 F95 正式档能否直读
    try:
        f95 = json.loads(F95_SAVE.read_text(encoding="utf-8"))
        snap = load_save(f95)
        st = abyss() if snap else {"map": None, "best": None}
        ok = bool(snap) and st["map"] == "abyss-F95" and st["best"] == 95
        record("旧档直读-F95", ok, f"map={st['map']} best={st['best']}")
    except Exception as exc:  # noqa: BLE001
        record("旧档直读-F95", False, f"异常 {exc}")

    # 2) 0.10.18 时代的 F320 通关档能否直读
    try:
        save = json.loads(json.dumps(base))
        save["currentMapId"] = "abyss-F320"
        save["abyssBest"] = 320
        save["abyssFloor"] = 320
        prog = save.setdefault("mapProgress", {})
        for key in [k for k in prog if k.startswith("abyss-")]:
            prog.pop(key)
        prog["abyss-F320"] = {
            "kills": 5, "need": 5, "bossDefeated": True, "completed": True,
            "rewardClaimed": True, "completionAnnounced": True, "resourceClaimed": False,
            "siteClaimed": False, "echoEarlyDefeated": False, "bossMarksAwarded": True,
            "killAnnounced": True,
        }
        snap = load_save(save)
        st = abyss() if snap else {"map": None, "best": None}
        ok = bool(snap) and st["map"] == "abyss-F320" and st["best"] == 320
        record("旧档直读-F320", ok, f"map={st['map']} best={st['best']}")
    except Exception as exc:  # noqa: BLE001
        record("旧档直读-F320", False, f"异常 {exc}")

    # 3) F319 通关后按 T 放行进 F320
    try:
        save = json.loads(json.dumps(base))
        save["currentMapId"] = "abyss-F319"
        save["abyssBest"] = 319
        save["abyssFloor"] = 319
        prog = save.setdefault("mapProgress", {})
        for key in [k for k in prog if k.startswith("abyss-")]:
            prog.pop(key)
        prog["abyss-F319"] = {
            "kills": 5, "need": 5, "bossDefeated": True, "completed": True,
            "rewardClaimed": True, "completionAnnounced": True, "resourceClaimed": True,
            "siteClaimed": True, "echoEarlyDefeated": False, "bossMarksAwarded": True,
            "killAnnounced": True,
        }
        snap = load_save(save)
        before = snap.get("currentMapId") if snap else None
        ev("import('/main.js').then(m => m.enterAbyss(320))", True)
        time.sleep(2.5)
        snap = snapshot() or {}
        st = abyss()
        ok = before == "abyss-F319" and st["map"] == "abyss-F320" and st["floor"] == 320 and st["best"] == 320
        record("F319→F320 放行", ok, f"{before}→{st['map']} floor={st['floor']} best={st['best']}")
    except Exception as exc:  # noqa: BLE001
        record("F319→F320 放行", False, f"异常 {exc}")

    # 4) F320 通关后按 T 被拦（提示 + 不换图）
    try:
        save = json.loads(json.dumps(base))
        save["currentMapId"] = "abyss-F320"
        save["abyssBest"] = 320
        save["abyssFloor"] = 320
        prog = save.setdefault("mapProgress", {})
        for key in [k for k in prog if k.startswith("abyss-")]:
            prog.pop(key)
        prog["abyss-F320"] = {
            "kills": 5, "need": 5, "bossDefeated": True, "completed": True,
            "rewardClaimed": True, "completionAnnounced": True, "resourceClaimed": True,
            "siteClaimed": True, "echoEarlyDefeated": False, "bossMarksAwarded": True,
            "killAnnounced": True,
        }
        snap = load_save(save)
        before = snap.get("currentMapId") if snap else None
        ev("import('/main.js').then(m => m.enterAbyss(321))", True)
        time.sleep(1.5)
        snap = snapshot() or {}
        toast = ev("(document.querySelector('.toast') || {}).textContent || ''")
        st = abyss()
        alive = len([e for e in (snap or {}).get("entities", []) if e.get("alive")])
        ok = (
            before == "abyss-F320"
            and st["map"] == "abyss-F320"
            and st["floor"] == 320
            and st["best"] == 320
            and "实验层·未开放" in (toast or "")
        )
        record("F320→F321 拦截", ok, f"{before}→{st['map']} floor={st['floor']} best={st['best']} 存活 {alive} 只 toast={toast[:40]}")
    except Exception as exc:  # noqa: BLE001
        record("F320→F321 拦截", False, f"异常 {exc}")

    # 5) 拦截后 localStorage 里的 abyssBest 没被写坏（重载再读一次）
    try:
        L.cdp("Page.reload")
        time.sleep(6)
        wait_ready()
        raw = ev(f"localStorage.getItem('{SAVE_KEY}')")
        saved = json.loads(raw) if raw else {}
        ok = saved.get("abyssBest") == 320 and saved.get("abyssFloor") == 320 and saved.get("currentMapId") == "abyss-F320"
        record("abyssBest 不被写坏", ok, f"存档 best={saved.get('abyssBest')} floor={saved.get('abyssFloor')} map={saved.get('currentMapId')}")
    except Exception as exc:  # noqa: BLE001
        record("abyssBest 不被写坏", False, f"异常 {exc}")

    # 6) 退回 F320 还能继续刷：怪存活 → 点怪锁定 → 普攻掉血 → 击杀计数 +1
    try:
        save = json.loads(json.dumps(base))
        save["player"]["hp"] = save["player"].get("maxHp", 1583)
        save["player"]["potion"] = 6
        save["currentMapId"] = "abyss-F320"
        save["abyssBest"] = 320
        save["abyssFloor"] = 320
        prog = save.setdefault("mapProgress", {})
        for key in [k for k in prog if k.startswith("abyss-")]:
            prog.pop(key)
        prog["abyss-F320"] = {
            "kills": 0, "need": 5, "bossDefeated": False, "completed": False,
            "rewardClaimed": False, "completionAnnounced": False, "resourceClaimed": False,
            "siteClaimed": False, "echoEarlyDefeated": False, "bossMarksAwarded": False,
            "killAnnounced": False,
        }
        snap = load_save(save)
        alive = len([e for e in (snap or {}).get("entities", []) if e.get("alive")])
        ok_alive = alive >= 5

        def click_el(element_id):
            box = json.loads(
                ev(
                    "(()=>{const b=document.getElementById('%s');const r=b.getBoundingClientRect();"
                    "return JSON.stringify({x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)})})()" % element_id
                )
            )
            for kind in ("mousePressed", "mouseReleased"):
                L.cdp("Input.dispatchMouseEvent", type=kind, x=box["x"], y=box["y"], button="left", clickCount=1)

        def mob_info(cfg):
            # 0.10.26：部分 Chromium 在 awaitPromise+returnByValue 下直接把 JSON 字符串
            # 还原成对象；这里兼容两种返回，避免测试脚本把 dict 再 json.loads 一次。
            raw = ev(cfg, True)
            return json.loads(raw) if isinstance(raw, str) else raw

        # 锁定最脆的活怪（流浪武者 500 血，一两刀就能收；比啃 1.1 万血的禁卫稳）
        pick = mob_info(
            """(()=>{const r=window.__ONEKNIFE_E2E__.modules.render;const s=window.__ONEKNIFE_E2E__.snapshot();const p=s.player;
            const cam=r.getCamera(),vs=r.getViewScale();const rect=document.getElementById('gameCanvas').getBoundingClientRect();
            const t=s.entities.filter(e=>e.alive&&!e.friendly&&!e.boss&&e.name!=='流浪武者').sort((a,b)=>a.hp-b.hp)[0];
            const x=Math.min(rect.right-60,Math.max(rect.left+60,rect.left+(t.x-cam.x)*vs));
            const y=Math.min(rect.bottom-80,Math.max(rect.top+140,rect.top+(t.y-cam.y)*vs));
            return JSON.stringify({x:Math.round(x),y:Math.round(y),d:Math.round(Math.hypot(t.x-p.x,t.y-p.y)),n:t.name,id:t.id,hp:t.hp})})()"""
        )
        target_id = pick["id"]

        def walk_to():
            info = mob_info(
                """(()=>{const r=window.__ONEKNIFE_E2E__.modules.render;const s=window.__ONEKNIFE_E2E__.snapshot();const p=s.player;
                const cam=r.getCamera(),vs=r.getViewScale();const rect=document.getElementById('gameCanvas').getBoundingClientRect();
                const t=s.entities.find(e=>e.id==='%s');const x=Math.min(rect.right-60,Math.max(rect.left+60,rect.left+(t.x-cam.x)*vs));
                const y=Math.min(rect.bottom-80,Math.max(rect.top+140,rect.top+(t.y-cam.y)*vs));
                return JSON.stringify({x:Math.round(x),y:Math.round(y),d:Math.round(Math.hypot(t.x-p.x,t.y-p.y))})})()"""
                % target_id
            )
            if info["d"] > 150:
                for kind in ("mousePressed", "mouseReleased"):
                    L.cdp("Input.dispatchMouseEvent", type=kind, x=info["x"], y=info["y"], button="left", clickCount=1)
                time.sleep(2.2)
            return info["d"]

        for _ in range(6):
            if walk_to() <= 150:
                break

        # 点怪锁定
        lock = mob_info(
            """(()=>{const r=window.__ONEKNIFE_E2E__.modules.render;const s=window.__ONEKNIFE_E2E__.snapshot();
            const t=s.entities.find(e=>e.id==='%s');const cam=r.getCamera(),vs=r.getViewScale();
            const rect=document.getElementById('gameCanvas').getBoundingClientRect();
            return JSON.stringify({x:Math.round(rect.left+(t.x-cam.x)*vs),y:Math.round(rect.top+(t.y-cam.y)*vs)})})()"""
            % target_id
        )
        for kind in ("mousePressed", "mouseReleased"):
            L.cdp("Input.dispatchMouseEvent", type=kind, x=lock["x"], y=lock["y"], button="left", clickCount=1)
        time.sleep(0.6)
        locked = ev("window.__ONEKNIFE_E2E__.testApi.state().player.targetId || null") == target_id

        def hp_of(entity_id):
            raw = ev(
                "(()=>{const e=window.__ONEKNIFE_E2E__.snapshot().entities.find(e=>e.id==='%s');return JSON.stringify(e?e.hp:-1)})()"
                % entity_id
            )
            return json.loads(raw)

        hp0 = hp_of(target_id)
        min_hp = hp0
        killed = False
        # 0.10.26：F320 禁卫 1.1 万血，70s 只能打到 2599；放宽到 150s 才能验证“击杀计数+1”。
        deadline = time.time() + 150
        while time.time() < deadline:
            prog_now = json.loads(ev("JSON.stringify((window.__ONEKNIFE_E2E__.testApi.state().mapProgress||{})['abyss-F320']||{})"))
            if prog_now.get("kills", 0) >= 1:
                killed = True
                break
            now_hp = hp_of(target_id)
            if isinstance(now_hp, (int, float)) and 0 <= now_hp < min_hp:
                min_hp = now_hp
            php = ev("window.__ONEKNIFE_E2E__.snapshot().player.hp")
            pot = ev("window.__ONEKNIFE_E2E__.testApi.state().player.potion")
            if isinstance(php, (int, float)) and php < 700 and pot:
                click_el("potionBtn")
                time.sleep(0.4)
            if walk_to() > 150:
                continue
            click_el("normalAttackBtn")
            time.sleep(0.6)

        damaged = min_hp < hp0
        prog_now = json.loads(ev("JSON.stringify((window.__ONEKNIFE_E2E__.testApi.state().mapProgress||{})['abyss-F320']||{})"))
        st_now = abyss()
        ok = ok_alive and locked and damaged and killed and st_now["best"] == 320
        record(
            "F320 退回继续刷",
            ok,
            f"存活 {alive} 只 目标={pick['n']} 锁定={locked} 最低血 {hp0}→{min_hp} 击杀计数={prog_now.get('kills')} best={st_now['best']}",
        )
    except Exception as exc:  # noqa: BLE001
        import traceback
        record("F320 退回继续刷", False, f"异常 {exc} | {traceback.format_exc()[-1200:]}")

    passed = sum(1 for item in RESULTS if item["pass"])
    summary = {"passed": passed, "total": len(RESULTS), "cases": RESULTS}
    print("[compat] SUMMARY " + json.dumps(summary, ensure_ascii=False), flush=True)
    # 0.10.25：报告名跟随 VERSION，禁止写死版本号覆盖上一轮证据。
    version = (ROOT / "VERSION").read_text(encoding="utf-8").strip()
    report = ROOT / "dist" / f"save-compat-{version}.json"
    report.parent.mkdir(parents=True, exist_ok=True)
    report.write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"[compat] 报告：{report}", flush=True)

    if not args.keep:
        chrome.terminate()
    raise SystemExit(0 if passed == len(RESULTS) else 1)


if __name__ == "__main__":
    main()
