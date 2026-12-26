#!/usr/bin/env python3
"""0.11.361：清扫「立绘里带着整块场景背景」的素材（覆盖率型缺陷）。

背景
- 0.11.359 修的是「白底未抠」的深层 6 只；0.11.360 修的是「太暗看不见」的 9 只。
- 本轮用「不透明像素占 bbox 的比例」扫 106 只立绘，发现一条新的异常簇：
  星骸兵 / 冰壳魔 / 霜牙狼 / 雪原猎手 / 冻尸兵 五只覆盖率 **0.95**（中位 0.41）——
  也就是整张图几乎全不透明，说明**生成时的场景背景没被抠掉**，游戏里表现为角色身上糊着一块小照片。
- 另有 0.70–0.84 的一批（不灭战魂 / 寻宝恶徒 / 虚影刺客 / 战场怨魂 / 毒虫）属「局部场景残留」，
  在暗底色章节里会糊成一块色块。

做法（不动模型，纯后处理）
1. 用**画面四边的中位色**当背景种子色（不是只取四角，避免角落有高光/阴影把种子带偏）；
2. 从四边 flood fill 与种子色欧氏距离 < tol 的像素，置透明；
3. 再对「已透明像素的邻接半透明白边」做一次 despill，去掉锯齿；
4. 只删**不与主体连通**的小碎块（`cleanup_residual`），避免把角色内部的高光掏空。

用法
- `python3 tools/strip-sprite-bg.py --check`：只输出覆盖率排名，不改文件
- `python3 tools/strip-sprite-bg.py --names 雪原猎手 --apply`：处理指定怪的四帧
- `--coverage 0.9`：批量模式，处理覆盖率 ≥ 阈值的全部怪（危险，先 --check 看名单）
- `--tol 42` / `--despill 0`：抠底容差与去边强度

原图统一备份到 `tmp/sprite-strip-backup-<时间戳>/`（.gitignore 内），便于回滚。
"""

from __future__ import annotations

import argparse
import glob
import os
import shutil
from datetime import datetime

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, "game", "assets")
FRAMES = ["idle", "walk", "attack", "hit"]
SKIP_PREFIX = ("equip-", "skill-", "panel-", "fx-", "prop-", "map-", "ui-", "status-", "icon-", "hero-")


def coverage(im: Image.Image) -> float:
    """不透明像素（alpha>40）占 bbox 的比例；抠好的立绘通常 0.2–0.7，带场景背景的接近 1.0。"""
    bb = im.getbbox()
    if not bb:
        return 0.0
    crop = im.crop(bb)
    alpha = crop.split()[3]
    data = list(alpha.getdata())
    return sum(1 for v in data if v > 40) / len(data)


def border_seed(im: Image.Image) -> tuple[int, int, int]:
    """取画面四周 3px 边框内**不透明像素**的中位色当背景种子色。"""
    w, h = im.size
    px = im.load()
    samples: list[tuple[int, int]] = []
    for x in range(w):
        for y in list(range(0, 3)) + list(range(h - 3, h)):
            samples.append((x, y))
    for y in range(h):
        for x in list(range(0, 3)) + list(range(w - 3, w)):
            samples.append((x, y))
    rs, gs, bs = [], [], []
    for x, y in samples:
        r, g, b, a = px[x, y]
        if a > 40:
            rs.append(r)
            gs.append(g)
            bs.append(b)

    def med(vals: list[int]) -> int:
        if not vals:
            return 0
        vals = sorted(vals)
        return vals[len(vals) // 2]

    return med(rs), med(gs), med(bs)


def strip(im: Image.Image, tol: float, despill: float) -> tuple[Image.Image, int]:
    """四边 flood fill 抠掉与背景种子色接近的连通区域，返回（新图, 清除像素数）。"""
    im = im.convert("RGBA")
    w, h = im.size
    px = im.load()
    sr, sg, sb = border_seed(im)
    tol2 = tol * tol

    def close(x: int, y: int) -> bool:
        r, g, b, a = px[x, y]
        if a == 0:
            return False
        d = (r - sr) ** 2 + (g - sg) ** 2 + (b - sb) ** 2
        return d <= tol2

    seen = bytearray(w * h)
    stack: list[tuple[int, int]] = []
    for x in range(w):
        stack.append((x, 0))
        stack.append((x, h - 1))
    for y in range(h):
        stack.append((0, y))
        stack.append((w - 1, y))

    cleared = 0
    while stack:
        x, y = stack.pop()
        idx = y * w + x
        if seen[idx] or not close(x, y):
            continue
        seen[idx] = 1
        r, g, b, _a = px[x, y]
        px[x, y] = (r, g, b, 0)
        cleared += 1
        if x > 0:
            stack.append((x - 1, y))
        if x + 1 < w:
            stack.append((x + 1, y))
        if y > 0:
            stack.append((x, y - 1))
        if y + 1 < h:
            stack.append((x, y + 1))

    if despill > 0:
        # 边缘去溢色：与全透明像素相邻、且自身仍偏向背景色的像素，压暗/降 alpha
        edge = []
        for y in range(h):
            for x in range(w):
                r, g, b, a = px[x, y]
                if a < 30:
                    continue
                near_clear = False
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    nx, ny = x + dx, y + dy
                    if 0 <= nx < w and 0 <= ny < h and px[nx, ny][3] == 0:
                        near_clear = True
                        break
                if not near_clear:
                    continue
                d = ((r - sr) ** 2 + (g - sg) ** 2 + (b - sb) ** 2) ** 0.5
                if d < tol * 1.8:
                    edge.append((x, y, r, g, b, a, d))
        for x, y, r, g, b, a, d in edge:
            k = max(0.0, 1 - d / (tol * 1.8)) * despill
            px[x, y] = (r, g, b, int(a * (1 - k)))
    return im, cleared


def cleanup_residual(im: Image.Image, min_area: int = 24) -> int:
    """删掉不与主体连通的小碎块（场景残留的孤立斑点），保留最大连通块。"""
    from collections import deque

    im = im.convert("RGBA")
    w, h = im.size
    px = im.load()
    seen = bytearray(w * h)
    comps: list[list[tuple[int, int]]] = []
    for y in range(h):
        for x in range(w):
            idx = y * w + x
            if seen[idx] or px[x, y][3] == 0:
                continue
            q = deque([(x, y)])
            seen[idx] = 1
            cells = []
            while q:
                cx, cy = q.popleft()
                cells.append((cx, cy))
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    nx, ny = cx + dx, cy + dy
                    if 0 <= nx < w and 0 <= ny < h:
                        ni = ny * w + nx
                        if not seen[ni] and px[nx, ny][3] > 0:
                            seen[ni] = 1
                            q.append((nx, ny))
            comps.append(cells)
    if len(comps) <= 1:
        return 0
    comps.sort(key=len, reverse=True)
    removed = 0
    for cells in comps[1:]:
        if len(cells) < min_area:
            for x, y in cells:
                r, g, b, _a = px[x, y]
                px[x, y] = (r, g, b, 0)
                removed += 1
    return removed


def sprite_names() -> list[str]:
    out = []
    for p in sorted(glob.glob(os.path.join(ASSETS, "monster-full-*-idle.webp"))):
        base = os.path.basename(p)[len("monster-full-") : -len("-idle.webp")]
        if base.startswith(SKIP_PREFIX):
            continue
        out.append(base)
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--names", nargs="*", default=None, help="指定怪名（默认按 --coverage 批量）")
    ap.add_argument("--coverage", type=float, default=0.9, help="批量模式覆盖率阈值")
    ap.add_argument("--tol", type=float, default=42.0, help="背景色欧氏距离容差")
    ap.add_argument("--despill", type=float, default=0.85, help="边缘去溢色强度 0~1")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--json", action="store_true", help="以 JSON 输出覆盖率表，供 check:sprites 守卫消费")
    args = ap.parse_args()

    names = sprite_names()
    rows = []
    for name in names:
        path = os.path.join(ASSETS, f"monster-full-{name}-idle.webp")
        im = Image.open(path).convert("RGBA")
        rows.append((coverage(im), name))
    rows.sort(reverse=True)

    if args.json:
        import json

        print(
            json.dumps(
                {"total": len(rows), "rows": [{"coverage": round(c, 3), "name": n} for c, n in rows]},
                ensure_ascii=False,
            )
        )
        return

    if args.names:
        targets = [r for r in rows if r[1] in set(args.names)]
    else:
        targets = [r for r in rows if r[0] >= args.coverage]

    print(f"[strip] 扫描 {len(rows)} 只；覆盖率最高 {rows[0][0]:.2f}（{rows[0][1]}），阈值 {args.coverage}")
    for cov, name in rows[:12]:
        mark = "← 处理" if (cov, name) in targets else ""
        print(f"  {cov:.2f}  {name:12s} {mark}")

    if args.check or not args.apply:
        print(f"[strip] 待处理 {len(targets)} 只：{', '.join(n for _c, n in targets) or '无'}")
        return
    if not targets:
        print("[strip] 没有命中，退出")
        return

    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    backup = os.path.join(ROOT, "tmp", f"sprite-strip-backup-{stamp}")
    os.makedirs(backup, exist_ok=True)
    for cov, name in targets:
        for frame in FRAMES:
            src = os.path.join(ASSETS, f"monster-full-{name}-{frame}.webp")
            if not os.path.exists(src):
                continue
            shutil.copy2(src, os.path.join(backup, os.path.basename(src)))
            im = Image.open(src).convert("RGBA")
            before = coverage(im)
            im2, cleared = strip(im, args.tol, args.despill)
            removed = cleanup_residual(im2)
            after = coverage(im2)
            if not args.dry_run:
                im2.save(src, "WEBP", quality=94, method=6)
            print(
                f"  {name:10s} {frame:6s} 覆盖 {before:.2f} → {after:.2f}"
                f"  清 {cleared}px  碎块 {removed}px"
            )
    print(f"[strip] 完成；原图备份 {backup}")


if __name__ == "__main__":
    main()
