#!/usr/bin/env python3
"""0.11.359：把「白底未抠图」的怪物立绘就地修成透明底。

背景（真实可见缺陷）
- 深层 6 只怪（镇国妖师 / 虚空影 / 潮骨水鬼 / 禁区猎杀者 / 魔血骑 / 堕神卫）的 24 张立绘
  （idle/attack/hit/walk）在生成时就带整块白底：透明像素只抠掉了四角，主体周围仍是实心白。
- 渲染层按透明抠图直接 drawImage，于是玩家在深层看到的是「白方块 + 黑剪影」，而不是立绘。
- 源 PNG 与现用 WebP 都是这个状态（`git show 12494672:game/assets/monster-full-镇国妖师-idle.png`
  实测不透明白占比 92.7%），所以不是 WebP 转换丢的 alpha，必须修图本身。

算法
- 只从**画面四边**向内 flood fill 连通的高亮近白像素并置透明；主体内部被轮廓包住的白色（衣袍高光）不会被误抠。
- 两阶段：先用较宽阈值清主背景，再用更低阈值补边缘残留（半透明白边）。
- 最后做一次 1px 的 alpha 羽化，避免硬切出锯齿。

用法
- `python3 tools/fix-white-bg-sprites.py --check`            只报告候选，不改文件
- `python3 tools/fix-white-bg-sprites.py --apply`            处理内置缺陷清单并写回
- `python3 tools/fix-white-bg-sprites.py --apply --glob 'assets/monster-full-潮骨*'` 处理指定文件

原图会先备份到 `tmp/sprite-backup-<时间戳>/`（该目录在 .gitignore 内），便于人工回滚对照。
"""

from __future__ import annotations

import argparse
import os
import shutil
import time
from collections import deque
from glob import glob

from PIL import Image

ASSETS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "game", "assets")

# 已确认的缺陷清单：6 只怪 × 4 帧（不含单帧静态版，那批同源一并检查）
KNOWN = [
    "镇国妖师",
    "虚空影",
    "潮骨水鬼",
    "禁区猎杀者",
    "魔血骑",
    "堕神卫",
]
FRAMES = ["idle", "walk", "attack", "hit"]


def white_ratio(im: Image.Image, thr: int = 235) -> tuple[float, int]:
    """采样统计「不透明像素里近白占比」，用来发现白底图（与既有审计脚本口径一致）。"""
    im = im.convert("RGBA")
    if im.width * im.height > 1200 * 1200:
        im = im.resize((160, 160))
    px = im.load()
    opaque = white = 0
    for y in range(0, im.height, 2):
        for x in range(0, im.width, 2):
            r, g, b, a = px[x, y]
            if a > 200:
                opaque += 1
                if r >= thr and g >= thr and b >= thr:
                    white += 1
    return (white / opaque if opaque else 0.0), opaque


def cut_edge_white(im: Image.Image, thr: int) -> int:
    """从四边 flood fill 连通近白像素并置透明，返回清除的像素数。"""
    w, h = im.size
    px = im.load()

    def is_white(x: int, y: int) -> bool:
        r, g, b, a = px[x, y]
        return a > 0 and r >= thr and g >= thr and b >= thr

    seen = bytearray(w * h)
    queue: deque[tuple[int, int]] = deque()

    def push(x: int, y: int) -> None:
        idx = y * w + x
        if seen[idx] or not is_white(x, y):
            return
        seen[idx] = 1
        queue.append((x, y))

    for x in range(w):
        push(x, 0)
        push(x, h - 1)
    for y in range(h):
        push(0, y)
        push(w - 1, y)

    cleared = 0
    while queue:
        x, y = queue.popleft()
        r, g, b, _a = px[x, y]
        px[x, y] = (r, g, b, 0)
        cleared += 1
        if x > 0:
            push(x - 1, y)
        if x + 1 < w:
            push(x + 1, y)
        if y > 0:
            push(x, y - 1)
        if y + 1 < h:
            push(x, y + 1)
    return cleared


def feather_alpha(im: Image.Image) -> None:
    """与全透明像素相邻、且自身仍然很白的边缘像素，按「有多白」降低 alpha，消掉硬切锯齿。"""
    w, h = im.size
    px = im.load()
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a == 0 or a < 200:
                continue
            if min(r, g, b) < 236:
                continue
            neighbour_clear = False
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = x + dx, y + dy
                if 0 <= nx < w and 0 <= ny < h and px[nx, ny][3] == 0:
                    neighbour_clear = True
                    break
            if neighbour_clear:
                # 越白越透，保留一点边光
                px[x, y] = (r, g, b, 96)


def process(path: str, backup_dir: str) -> dict:
    im = Image.open(path).convert("RGBA")
    before, _ = white_ratio(im)
    cleared = cut_edge_white(im, 232)
    cleared += cut_edge_white(im, 214)
    feather_alpha(im)
    after, _ = white_ratio(im)
    os.makedirs(backup_dir, exist_ok=True)
    shutil.copy2(path, os.path.join(backup_dir, os.path.basename(path)))
    im.save(path, "WEBP", quality=90, method=6)
    return {
        "file": os.path.basename(path),
        "white_before": round(before * 100, 1),
        "white_after": round(after * 100, 1),
        "cleared": cleared,
        "bytes": os.path.getsize(path),
    }


def targets(pattern: str | None) -> list[str]:
    # "-all" 是内部哨兵：体检全部立绘（守卫用），必须排在自定义 glob 之前判断
    if pattern == "-all":
        return sorted(glob(os.path.join(ASSETS, "monster-full-*.webp")))
    if pattern:
        return sorted(glob(os.path.join(ASSETS, pattern)))
    out: list[str] = []
    for name in KNOWN:
        for frame in FRAMES:
            out.append(os.path.join(ASSETS, f"monster-full-{name}-{frame}.webp"))
        # 单帧静态版（无动作后缀）同源，如存在一并处理
        static = os.path.join(ASSETS, f"monster-full-{name}.webp")
        if os.path.exists(static):
            out.append(static)
    return [p for p in out if os.path.exists(p)]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true", help="只报告白底占比，不改文件")
    ap.add_argument("--apply", action="store_true", help="执行抠白并写回")
    ap.add_argument("--glob", dest="pattern", help="自定义 assets 下的 glob，如 'monster-full-潮骨*'")
    ap.add_argument("--all", action="store_true", help="体检全部 monster-full-*.webp（守卫用，默认只查 KNOWN 清单）")
    ap.add_argument("--json", action="store_true", help="以 JSON 输出白底占比表，供 check:sprites 守卫消费")
    args = ap.parse_args()

    files = targets("-all" if args.all else args.pattern)
    if not files:
        raise SystemExit("没有匹配到文件")
    if args.json:
        import json

        rows = []
        for path in files:
            ratio, opaque = white_ratio(Image.open(path))
            rows.append(
                {"file": os.path.basename(path), "ratio": round(ratio, 4), "opaque": opaque}
            )
        rows.sort(key=lambda r: -r["ratio"])
        print(json.dumps({"total": len(rows), "rows": rows}, ensure_ascii=False))
        return

    if args.check or not args.apply:
        for path in files:
            ratio, opaque = white_ratio(Image.open(path))
            print(f"{os.path.basename(path):48s} 不透明白占比 {ratio * 100:5.1f}%  不透明像素 {opaque}")
        return

    backup_dir = os.path.join(
        os.path.dirname(ASSETS), "..", "tmp", f"sprite-backup-{time.strftime('%Y%m%d-%H%M%S')}"
    )
    for path in files:
        info = process(path, backup_dir)
        print(
            f"{info['file']:44s} 白底 {info['white_before']:5.1f}% → {info['white_after']:4.1f}%"
            f"  清除 {info['cleared']:5d}px  {info['bytes'] / 1024:5.1f}KB"
        )
    print(f"[fix-white-bg] 完成 {len(files)} 张，原图备份于 {os.path.abspath(backup_dir)}")


if __name__ == "__main__":
    main()
