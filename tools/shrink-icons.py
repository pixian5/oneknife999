#!/usr/bin/env python3
"""0.11.366：把「比实际显示尺寸大一圈」的图标缩到 128。

背景（真实浪费）
- `equip-*.webp` 13 张全是 256×256，合计 368KB；它们在装备栏 / 背包 / 商店里的显示尺寸约 32–44 CSS px，
  2x 屏也就 88px 上下。256 的像素有 84% 永远看不见，但每次首屏/开面板都要下载。
- 同类 `skill-*` / `status-*` / `panel-*` 早就是 128，说明族内约定本来就是 128。

做法
1. 只处理「边长 > --max」的图标，LANCZOS 缩到 --max（保持不拉伸，非方图按长边缩）；
2. 保留 alpha，WEBP quality 90 / method 6；
3. 原图备份到 `tmp/icon-shrink-backup-<时间戳>/`，并打印逐张与合计体积。

用法
- `python3 tools/shrink-icons.py --check`：只列超尺寸的图标与体积
- `python3 tools/shrink-icons.py --apply`：缩到 128 并写回
"""

from __future__ import annotations

import argparse
import glob
import json
import os
import shutil
from datetime import datetime

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, "game", "assets")

# 只覆盖「格子图标」族：它们在 UI 里的显示边长 ≤ 48 CSS px（2x 屏 96px）。
# `hero-*`（384×512）与 `player-*`（160×200）是全局立绘，不在本工具范围。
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


def icon_files() -> list[str]:
    out: list[str] = []
    for pat in PATTERNS:
        out.extend(sorted(glob.glob(os.path.join(ASSETS, pat))))
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--max", type=int, default=128, help="目标边长上限（默认 128）")
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--json", action="store_true")
    args = ap.parse_args()

    rows = []
    for path in icon_files():
        im = Image.open(path)
        w, h = im.size
        rows.append(
            {
                "name": os.path.splitext(os.path.basename(path))[0],
                "w": w,
                "h": h,
                "kb": round(os.path.getsize(path) / 1024, 1),
                "path": path,
            }
        )
    big = [r for r in rows if max(r["w"], r["h"]) > args.max]
    total_kb = sum(r["kb"] for r in rows)
    big_kb = sum(r["kb"] for r in big)

    if args.json:
        print(
            json.dumps(
                {
                    "total": len(rows),
                    "max": args.max,
                    "totalKb": round(total_kb, 1),
                    "oversizeKb": round(big_kb, 1),
                    "rows": [{k: r[k] for k in ("name", "w", "h", "kb")} for r in rows],
                    "oversize": [r["name"] for r in big],
                },
                ensure_ascii=False,
            )
        )
        return

    print(f"[shrink] 图标 {len(rows)} 张 · 合计 {total_kb:.0f}KB；边长 > {args.max} 的 {len(big)} 张（{big_kb:.0f}KB）：")
    for r in big:
        print(f"  {r['name']:24s} {r['w']}×{r['h']}  {r['kb']:.0f}KB")
    if not args.apply:
        return

    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    backup = os.path.join(ROOT, "tmp", f"icon-shrink-backup-{stamp}")
    os.makedirs(backup, exist_ok=True)
    saved = 0.0
    for r in big:
        path = r["path"]
        before = os.path.getsize(path) / 1024
        shutil.copy2(path, os.path.join(backup, os.path.basename(path)))
        im = Image.open(path).convert("RGBA")
        w, h = im.size
        scale = args.max / max(w, h)
        size = (max(1, round(w * scale)), max(1, round(h * scale)))
        im.resize(size, Image.LANCZOS).save(path, "WEBP", quality=90, method=6)
        after = os.path.getsize(path) / 1024
        saved += before - after
        print(f"  {r['name']:24s} {w}×{h} → {size[0]}×{size[1]}  {before:.0f}KB → {after:.0f}KB")
    print(f"[shrink] 合计省 {saved:.0f}KB；旧图备份 {backup}")


if __name__ == "__main__":
    main()
