#!/usr/bin/env python3
"""0.11.365：把「白底方块」图标改成与同类一致的暗底暖光图标。

背景（真实可见缺陷）
- 装备面板/背包里 `equip-boots` / `equip-helmet` / `equip-belt` 是**整块白底商品图**（四角 RGB≈251/250/230），
  而同类 `equip-bracelet` / `equip-neck` / `equip-ring` 都是「近黑底 + 金色辉光」。
- 实拍装备栏：这三格在深色 UI 上就是三块白瓦片，和周围的暗金格子完全不是一个画风。
- 同类问题还有 `panel-chain`（白角）与 `skill-warrior-2`（白底上的火焰特效）。

做法（只作用于「四角亮」的图标，一次到位）
1. 从图四边 flood 掉与角落同色的浅色底（逐通道容差 26，只吃浅色中性底，不碰金属高光）；
2. 生成一张与装备族一致的底：径向暗棕 → 边缘近黑，中心叠一层很淡的金色辉光；
3. 把抠出的主体合成上去，输出不透明 RGBA（与其它图标一致）；
4. 只写回指定名字，原图备份到 `tmp/icon-bg-backup-<时间戳>/`。

用法
- `python3 tools/fix-icon-bg.py --check`：只列「四角亮」的图标
- `python3 tools/fix-icon-bg.py --apply --names equip-boots,equip-helmet`
"""

from __future__ import annotations

import argparse
import glob
import os
import shutil
from collections import deque
from datetime import datetime

from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, "game", "assets")

# 参与体检的图标族（与 sprite-contact-sheet.py 的 icons 族保持一致）
PATTERNS = [
    "skill-*.webp",
    "status-*.webp",
    "equip-*.webp",
    "goods-*.webp",
    "panel-*.webp",
    "prop-*.webp",
    "currency-*.webp",
    "btn-*.webp",
]

CORNER_LIGHT = 200  # 四角平均亮度 ≥ 这个值 → 认定「浅底图标」


def luma(px) -> float:
    r, g, b = px[0], px[1], px[2]
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def corner_luma(im: Image.Image) -> float:
    w, h = im.size
    pts = [(1, 1), (w - 2, 1), (1, h - 2), (w - 2, h - 2), (w // 2, 1), (w // 2, h - 2), (1, h // 2), (w - 2, h // 2)]
    vals = [luma(im.getpixel(p)) for p in pts]
    return sum(vals) / len(vals)


def icon_files() -> list[str]:
    out = []
    for pat in PATTERNS:
        out.extend(sorted(glob.glob(os.path.join(ASSETS, pat))))
    return out


def strip_light_bg(im: Image.Image, tol: int = 26) -> tuple[Image.Image, int]:
    """从四边 flood 掉与角落同色的浅底，返回 (RGBA 图, 清除像素数)。"""
    im = im.convert("RGBA")
    w, h = im.size
    px = im.load()
    # 取四角平均色作为「底色」
    ref = [0, 0, 0]
    for p in [(1, 1), (w - 2, 1), (1, h - 2), (w - 2, h - 2)]:
        c = px[p]
        for i in range(3):
            ref[i] += c[i] / 4
    # 底必须够亮才算「浅底」，否则不动（暗底图标本来就没问题）
    if luma(tuple(ref)) < 180:
        return im, 0

    def is_bg(c) -> bool:
        return (
            all(abs(c[i] - ref[i]) <= tol for i in range(3))
            and max(abs(c[0] - c[2]), abs(c[1] - c[2]), abs(c[0] - c[1])) <= 24
        )

    cleared = 0
    seen = bytearray(w * h)
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            q.append((x, y))
    while q:
        x, y = q.popleft()
        i = y * w + x
        if seen[i]:
            continue
        seen[i] = 1
        c = px[x, y]
        if c[3] == 0:
            # 已经是透明的：当通行证继续扩散，但不再计数
            pass
        elif not is_bg(c):
            continue
        else:
            px[x, y] = (0, 0, 0, 0)
            cleared += 1
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nx, ny = x + dx, y + dy
            if 0 <= nx < w and 0 <= ny < h:
                j = ny * w + nx
                if not seen[j]:
                    q.append((nx, ny))
    return im, cleared


def backdrop(size: tuple[int, int]) -> Image.Image:
    """与装备族一致的暗底：径向暗棕 → 边缘近黑，中心一层淡金辉光。"""
    w, h = size
    img = Image.new("RGB", (w, h), (12, 10, 8))
    d = ImageDraw.Draw(img)
    cx, cy = w / 2, h * 0.46
    far = (w**2 + h**2) ** 0.5 / 2
    # 由外到内画同心圆，最省事且没有 numpy 依赖
    steps = 90
    for i in range(steps):
        t = i / (steps - 1)  # 0=外圈 1=中心
        r = far * (1 - t)
        col = (
            int(12 + (62 - 12) * t),
            int(10 + (46 - 10) * t),
            int(8 + (30 - 8) * t),
        )
        d.ellipse([cx - r, cy - r * h / w, cx + r, cy + r * h / w], fill=col)
    # 淡金辉光
    glow = Image.new("L", (w, h), 0)
    gd = ImageDraw.Draw(glow)
    gr = min(w, h) * 0.34
    gd.ellipse([cx - gr, cy - gr, cx + gr, cy + gr], fill=48)
    glow = glow.filter(__import__("PIL.ImageFilter", fromlist=["GaussianBlur"]).GaussianBlur(radius=min(w, h) * 0.06))
    warm = Image.new("RGB", (w, h), (255, 206, 138))
    img = Image.composite(warm, img, glow)
    return img


def apply_one(path: str) -> tuple[float, float]:
    """返回 (处理前四角亮度, 处理后四角亮度)。"""
    before = corner_luma(Image.open(path).convert("RGBA"))
    im = Image.open(path).convert("RGBA")
    cut, cleared = strip_light_bg(im)
    bg = backdrop(cut.size).convert("RGBA")
    bg.alpha_composite(cut)
    bg.convert("RGBA").save(path, "WEBP", quality=92, method=6)
    after = corner_luma(Image.open(path).convert("RGBA"))
    print(f"  {os.path.basename(path)}: 清浅底 {cleared}px · 四角亮度 {before:.0f} → {after:.0f}")
    return before, after


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--names", default="", help="逗号分隔的图标名（不带扩展名）")
    ap.add_argument("--json", action="store_true")
    args = ap.parse_args()

    wanted = {x.strip() for x in args.names.split(",") if x.strip()}
    rows = []
    for path in icon_files():
        name = os.path.splitext(os.path.basename(path))[0]
        if wanted and name not in wanted:
            continue
        im = Image.open(path).convert("RGBA")
        rows.append((corner_luma(im), name, path))
    rows.sort(reverse=True)
    light = [r for r in rows if r[0] >= CORNER_LIGHT]

    if args.json:
        import json

        print(
            json.dumps(
                {
                    "total": len(rows),
                    "threshold": CORNER_LIGHT,
                    "rows": [{"name": n, "corner": round(c, 1)} for c, n, _ in rows],
                    "light": [n for _, n, _ in light],
                },
                ensure_ascii=False,
            )
        )
        return

    print(f"[icon-bg] 共 {len(rows)} 张图标；四角亮度 ≥ {CORNER_LIGHT} 的浅底图标 {len(light)} 张：")
    for c, name, _ in light:
        print(f"  {c:6.0f}  {name}")
    if not args.apply:
        return

    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    backup = os.path.join(ROOT, "tmp", f"icon-bg-backup-{stamp}")
    os.makedirs(backup, exist_ok=True)
    targets = light if not wanted else [r for r in rows if r[1] in wanted]
    for _c, name, path in targets:
        shutil.copy2(path, os.path.join(backup, os.path.basename(path)))
        before, after = apply_one(path)
        if after >= CORNER_LIGHT:
            print(f"  ⚠ {name} 处理后四角仍亮（{after:.0f}），可能需要手工确认")
    print(f"[icon-bg] 结束，旧图备份 {backup}")


if __name__ == "__main__":
    main()
