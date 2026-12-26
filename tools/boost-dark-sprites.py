#!/usr/bin/env python3
"""0.11.360：暗色立绘在暗底色章节上「看不见」——按对比度自动提亮 + 轮廓光。

背景（真实可见缺陷）
- 实拍 `stage_056`（幽冥鬼蜮，底色 #252033）：`幽冥噬魂将军` / `幽冥骑士` / `幽冥摄魂鬼` 只剩名字条与血条浮在空中，
  立绘本身在画面上几乎看不见。
- 量化：把立绘 alpha≥120 的像素合成到章节底色上，用 WCAG 对比度与底色比较，
  噬魂将军 **1.16**、幽冥骑士 **1.25**、苔冠树精 **1.31**（正常立绘 2.5–9.5）。对比度 < 1.6 时人眼基本分不出轮廓。

为什么改素材而不是改渲染
- 渲染层 `drawEntity` 在首屏 6 请求的 `render`/`main` 包里，加「轮廓光」代码要占首屏预算（当前余量 1.3KB）；
  而且 `ctx.shadowBlur` 每帧十余只怪 × 160px 贴图在 2 核云机上会掉帧。
- 素材侧处理零字节增加、一次到位，且可以只作用在「确实看不见」的那批图上，不牵连整体美术风格。

做法（只作用于对比度低于阈值的立绘，四帧同参数）
1. gamma 提亮（默认 0.75）+ 最低亮度抬升（默认 30），保留色相与 alpha；
2. 边缘像素混入浅冷色（默认 34% × #B8C4D8）形成 1px 轮廓光，保证在任意底色上都有可辨外沿。

用法
- `python3 tools/boost-dark-sprites.py --check`：只输出对比度表（按所属章节底色取最差者）
- `python3 tools/boost-dark-sprites.py --apply`：对低于阈值的怪四帧一起处理，原图备份到 `tmp/sprite-boost-backup-<ts>/`
"""

from __future__ import annotations

import argparse
import glob
import os
import re
import shutil
from datetime import datetime

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, "game", "assets")
MAPS = os.path.join(ROOT, "game", "src", "maps.js")
FRAMES = ["idle", "walk", "attack", "hit"]
# UI 图标/特效本来就是白底或高亮，不参与
SKIP_PREFIX = ("equip-", "skill-", "panel-", "fx-", "prop-", "map-", "ui-", "status-", "icon-", "hero-")


def hex_rgb(h: str) -> tuple[int, int, int]:
    h = h.lstrip("#")
    return tuple(int(h[i : i + 2], 16) for i in (0, 2, 4))


def rel_lum(c: tuple[int, int, int]) -> float:
    def f(v: float) -> float:
        v /= 255
        return v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4

    r, g, b = (f(x) for x in c)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contrast(a: tuple[int, int, int], b: tuple[int, int, int]) -> float:
    la, lb = rel_lum(a), rel_lum(b)
    hi, lo = max(la, lb), min(la, lb)
    return (hi + 0.05) / (lo + 0.05)


def chapter_grounds() -> list[tuple[str, tuple[int, int, int], list[str], str]]:
    """从 maps.js 抽「章节名 / 地面底色 / 怪物名单 / 首领名」（0.11.364 起也服务首领族）。"""
    src = open(MAPS, encoding="utf-8").read()
    out = []
    for m in re.finditer(
        r'\{\s*name:\s*"([^"]+)",\s*short:\s*"[^"]+".*?ground:\s*"([^"]+)".*?monsters:\s*\[([^\]]*)\].*?boss:\s*"([^"]+)"',
        src,
        re.S,
    ):
        mons = re.findall(r'"([^"]+)"', m.group(3))
        out.append((m.group(1), hex_rgb(m.group(2)), mons, m.group(4)))
    return out


# 族 → (idle 文件 glob, 名字正则, 四帧文件命名)。
# 首领 idle 是 `boss-full-<名>.webp`（无 -idle 后缀），其余三帧带动作后缀。
FAMILIES = {
    "monster": {
        "glob": "monster-full-*-idle.webp",
        "re": r"monster-full-(.+)-idle\.webp$",
    },
    "boss": {
        "glob": "boss-full-*.webp",
        "re": r"boss-full-(.+?)(?:-idle)?\.webp$",
    },
}


def frame_path(name: str, frame: str, family: str = "monster") -> str:
    """四帧落盘路径（首领 idle 无 -idle 后缀）。"""
    if family == "boss":
        tail = "" if frame == "idle" else f"-{frame}"
        return os.path.join(ASSETS, f"boss-full-{name}{tail}.webp")
    return os.path.join(ASSETS, f"monster-full-{name}-{frame}.webp")


def sprite_names(family: str = "monster") -> list[tuple[str, str]]:
    """返回 (显示名, 文件基名) —— 文件基名可能是 `精英-xxx`。"""
    spec = FAMILIES[family]
    rows = []
    for path in sorted(glob.glob(os.path.join(ASSETS, spec["glob"]))):
        base = os.path.basename(path)
        if family == "boss" and re.search(r"-(attack|walk|hit)\.webp$", base):
            continue
        name = re.match(spec["re"], base).group(1)
        if family == "boss":
            name = re.sub(r"-(attack|walk|hit)$", "", name)
        rows.append((name, name))
    return rows


def worst_contrast(path: str, grounds, family: str = "monster") -> tuple[float, str, str]:
    name = re.match(FAMILIES[family]["re"], os.path.basename(path)).group(1)
    if family == "boss":
        name = re.sub(r"-(attack|walk|hit)$", "", name)
    bare = name.replace("精英-", "").replace("深层-", "")
    if family == "boss":
        # 首领按章节 boss 字段双向包含匹配
        targets = [(cname, g) for cname, g, _mons, bname in grounds if bname and (bare in bname or bname in bare)]
    else:
        targets = [(cname, g) for cname, g, mons, _b in grounds if any(bare == x or bare in x or x in bare for x in mons)]
    if not targets:
        return 99.0, "-", "-"
    im = Image.open(path).convert("RGBA")
    px = im.load()
    w, h = im.size
    worst = (99.0, "-", "-")
    for cname, bg in targets:
        vals = []
        for y in range(0, h, 2):
            for x in range(0, w, 2):
                r, g, b, a = px[x, y]
                if a < 120:
                    continue
                comp = (
                    int(r * a / 255 + bg[0] * (1 - a / 255)),
                    int(g * a / 255 + bg[1] * (1 - a / 255)),
                    int(b * a / 255 + bg[2] * (1 - a / 255)),
                )
                vals.append(contrast(comp, bg))
        if not vals:
            continue
        avg = sum(vals) / len(vals)
        if avg < worst[0]:
            worst = (avg, cname, "#%02x%02x%02x" % bg)
    return worst


def boost(im: Image.Image, gamma: float, floor_l: int, rim_mix: float, rim_rgb: tuple[int, int, int]) -> Image.Image:
    im = im.convert("RGBA")
    px = im.load()
    w, h = im.size
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            out = []
            for c in (r, g, b):
                v = (c / 255) ** gamma
                v = max(v, floor_l / 255)
                out.append(min(255, int(v * 255)))
            px[x, y] = (out[0], out[1], out[2], a)
    # 轮廓光：只碰「四邻里有透明像素」的主体边缘
    edges = []
    for y in range(h):
        for x in range(w):
            if px[x, y][3] == 0:
                continue
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = x + dx, y + dy
                if 0 <= nx < w and 0 <= ny < h and px[nx, ny][3] == 0:
                    edges.append((x, y))
                    break
    for x, y in edges:
        r, g, b, a = px[x, y]
        px[x, y] = (
            int(r * (1 - rim_mix) + rim_rgb[0] * rim_mix),
            int(g * (1 - rim_mix) + rim_rgb[1] * rim_mix),
            int(b * (1 - rim_mix) + rim_rgb[2] * rim_mix),
            a,
        )
    return im


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--threshold", type=float, default=1.55)
    ap.add_argument("--gamma", type=float, default=0.75)
    ap.add_argument("--floor", type=int, default=30)
    ap.add_argument("--rim-mix", type=float, default=0.34)
    ap.add_argument("--json", action="store_true", help="以 JSON 输出对比度表，供 check:sprites 守卫消费")
    # 0.11.363：--apply 原本会把所有低于阈值的怪一起改，容易把「偏暗但有氛围」的一起提亮。
    # 改用 --names 精确点名，做体检-样张-单点修 的闭环。
    ap.add_argument("--names", default="", help="只处理指定怪（逗号分隔）；留空则按阈值全量")
    ap.add_argument("--family", default="monster", choices=sorted(FAMILIES), help="美术族：monster（默认）/ boss")
    args = ap.parse_args()

    family = args.family
    grounds = chapter_grounds()
    rows = []
    for name, base in sprite_names(family):
        if base.startswith(SKIP_PREFIX):
            continue
        path = frame_path(base, "idle", family)
        c, cname, ghex = worst_contrast(path, grounds, family)
        rows.append((c, name, cname, ghex))
    rows.sort()

    if args.json:
        import json

        print(
            json.dumps(
                {
                    "total": len(rows),
                    "threshold": args.threshold,
                    "rows": [
                        {"contrast": round(c, 3), "name": name, "chapter": cname, "ground": ghex}
                        for c, name, cname, ghex in rows
                    ],
                },
                ensure_ascii=False,
            )
        )
        return

    if args.names:
        wanted = {x.strip() for x in args.names.split(",") if x.strip()}
        weak = [r for r in rows if r[1] in wanted]
    else:
        weak = [r for r in rows if r[0] < args.threshold]
    print(f"[boost] 共 {len(rows)} 只；对比度低于 {args.threshold} 的 {len(weak)} 只：")
    for c, name, cname, ghex in weak:
        print(f"  {c:.2f}  {name:12s} {cname:6s} {ghex}")
    if args.check or not args.apply:
        if not args.check:
            print("[boost] 只做检查；要写回请加 --apply")
        return

    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    backup = os.path.join(ROOT, "tmp", f"sprite-boost-backup-{stamp}")
    os.makedirs(backup, exist_ok=True)
    for c, name, _cname, _ghex in weak:
        for frame in FRAMES:
            src = frame_path(name, frame, family)
            if not os.path.exists(src):
                continue
            shutil.copy2(src, os.path.join(backup, os.path.basename(src)))
            im = boost(Image.open(src), args.gamma, args.floor, args.rim_mix, (184, 196, 216))
            im.save(src, "WEBP", quality=94, method=6)
        print(f"  已处理 {name}")
    # 处理前后对比图（深灰底），便于人眼验收
    preview_dir = os.path.join(ROOT, "tmp", "boost-preview")
    os.makedirs(preview_dir, exist_ok=True)
    for c, name, cname, ghex in weak[:8]:
        bg = hex_rgb(ghex)
        im = Image.open(frame_path(name, "idle", family)).convert("RGBA")
        canvas = Image.new("RGBA", (240, 240), bg + (255,))
        canvas.alpha_composite(im.resize((200, 200), Image.LANCZOS), (20, 20))
        canvas.convert("RGB").save(os.path.join(preview_dir, f"{name}.png"))
    print(f"[boost] 完成；旧图备份 {backup}，预览 {preview_dir}")


if __name__ == "__main__":
    main()
