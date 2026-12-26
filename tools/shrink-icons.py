#!/usr/bin/env python3
"""0.11.366/0.11.367：把「比实际显示尺寸大一圈」的素材缩到合理尺寸。

背景（真实浪费）
- 图标族：`equip-*.webp` 13 张全是 256×256，合计 368KB；它们在装备栏 / 背包 / 商店里的显示尺寸约 32–44 CSS px，
  2x 屏也就 88px 上下。256 的像素有 84% 永远看不见，但每次开面板都要下载。（0.11.366 已缩到 128）
- 首领头像族：`boss-<名>.webp` 12 张全是 1024×1024，合计 2.0MB，但唯一用途是右上「首领情报」卡里的
  `.boss-portrait`，CSS 写明 **44×44 px**（2x 屏 88px）。1024 给 44 是 23 倍冗余 —— 一次开图省 2MB。（0.11.367）

判据（两族都按「CSS 显示尺寸 × 2」留余量）
- 图标族上限 128（显示 ≤44px → 2x 88，128 留 1.45x 冗余）
- 首领头像族上限 192（显示 44px → 2x 88，192 留 2.2x 冗余，给将来的大卡留空间）
- `hero-*`（384×512）**不在范围内**：`.class-portrait` 在 180px 宽卡片里显示 180×176，2x 屏正需要 360 宽，
  384 是刚好够用，再缩就会在选职业首屏糊掉。
- `player-*`（160×200）与 `boss-full-*`（256）按角色实体尺寸渲染，也不动。

做法
1. 只处理「边长 > --max」的图，LANCZOS 缩到 --max（保持不拉伸，非方图按长边缩）；
2. 保留 alpha，WEBP quality 90 / method 6；
3. 原图备份到 `tmp/asset-shrink-backup-<时间戳>/`，并打印逐张与合计体积。

用法
- `python3 tools/shrink-icons.py --check`：只列超尺寸的图与体积（默认 icons 族）
- `python3 tools/shrink-icons.py --apply`：缩到上限并写回
- `--family portraits`：改做首领头像族；`--family all`：两族都做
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
ICON_PATTERNS = [
    "skill-*.webp",
    "status-*.webp",
    "equip-*.webp",
    "goods-*.webp",
    "panel-*.webp",
    "prop-*.webp",
    "currency-*.webp",
    "btn-*.webp",
]

# 首领情报头像族：`boss-<名>.webp`（1024×1024），排除 `boss-full-*`（角色立绘四帧，按实体渲染）。
PORTRAIT_PATTERNS = ["boss-*.webp"]
PORTRAIT_EXCLUDE = ("boss-full-",)

# 0.11.368：画布/背景类「大图」族。判据和图片族不同——`render.js` 强制 `dpr=1`，
# 画布就是 1x 像素，超采样没有收益，只留 cover 裁切余量（工具 `tools/asset-size-audit.mjs` 会复核）。
#   abyssbg：深层底图（1600×900），画布桌面实测 1046×603 → 1280 长边已留 22% 余量；
#   skies  ：全屏页背景 `background-size:cover`（bg-battlefield 2730×1536），桌面视口 1440 → 1920 留 33%。
ABYSS_PATTERNS = ["abyss-bg-*.webp"]
SKY_PATTERNS = ["bg-*.webp"]

# 每族的默认上限（图片族 = CSS 显示尺寸 × 2 再留余量；画布族 = 画布长边 × 裁切余量）
DEFAULT_MAX = {"icons": 128, "portraits": 192, "abyssbg": 1280, "skies": 1920}
# 大图重编码的坑（0.11.368 实测）：原图本来就编得省，直接 q90 重存反而更大
# （abyss-bg-04 179KB → 221KB）。画布大图一律 q82，并且「只有更小才落盘」。
DEFAULT_QUALITY = {"icons": 90, "portraits": 90, "abyssbg": 82, "skies": 82}


FAMILY_PATTERNS = {"icons": ICON_PATTERNS, "portraits": PORTRAIT_PATTERNS, "abyssbg": ABYSS_PATTERNS, "skies": SKY_PATTERNS}


def collect(family: str) -> list[str]:
    """按族收集待检文件；`portraits` 排除 boss-full-*。"""
    patterns = FAMILY_PATTERNS[family]
    out: list[str] = []
    for pat in patterns:
        for path in sorted(glob.glob(os.path.join(ASSETS, pat))):
            base = os.path.basename(path)
            if family == "portraits" and base.startswith(PORTRAIT_EXCLUDE):
                continue
            out.append(path)
    return out


def icon_files() -> list[str]:
    """兼容旧调用：默认 icons 族。"""
    return collect("icons")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--family", default="icons", choices=["icons", "portraits", "abyssbg", "skies", "all"], help="素材族")
    ap.add_argument("--max", type=int, default=None, help="目标边长上限（默认 icons 128 / portraits 192）")
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--json", action="store_true")
    ap.add_argument("--quality", type=int, default=None, help="WEBP 质量（默认 icons/portraits 90，画布大图 82）")
    args = ap.parse_args()

    families = list(FAMILY_PATTERNS) if args.family == "all" else [args.family]
    if args.json and len(families) > 1:
        print(json.dumps({"error": "--json 一次只能查一族，请分别调用"}, ensure_ascii=False))
        raise SystemExit(2)
    family = families[0]
    limit = args.max if args.max is not None else DEFAULT_MAX[family]
    quality = args.quality if args.quality is not None else DEFAULT_QUALITY[family]

    rows = []
    for path in collect(family):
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
    big = [r for r in rows if max(r["w"], r["h"]) > limit]
    total_kb = sum(r["kb"] for r in rows)
    big_kb = sum(r["kb"] for r in big)

    if args.json:
        print(
            json.dumps(
                {
                    "family": family,
                    "total": len(rows),
                    "max": limit,
                    "totalKb": round(total_kb, 1),
                    "oversizeKb": round(big_kb, 1),
                    "rows": [{k: r[k] for k in ("name", "w", "h", "kb")} for r in rows],
                    "oversize": [r["name"] for r in big],
                },
                ensure_ascii=False,
            )
        )
        return

    label = {"icons": "图标", "portraits": "首领头像", "abyssbg": "深层底图", "skies": "页背景"}[family]
    print(f"[shrink] {label} {len(rows)} 张 · 合计 {total_kb:.0f}KB；边长 > {limit} 的 {len(big)} 张（{big_kb:.0f}KB）：")
    for r in big:
        print(f"  {r['name']:24s} {r['w']}×{r['h']}  {r['kb']:.0f}KB")
    if not args.apply:
        return

    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    backup = os.path.join(ROOT, "tmp", f"asset-shrink-backup-{stamp}")
    os.makedirs(backup, exist_ok=True)
    saved = 0.0
    kept = 0
    for r in big:
        path = r["path"]
        before = os.path.getsize(path) / 1024
        shutil.copy2(path, os.path.join(backup, os.path.basename(path)))
        im = Image.open(path).convert("RGBA")
        w, h = im.size
        scale = limit / max(w, h)
        size = (max(1, round(w * scale)), max(1, round(h * scale)))
        tmp_path = path + ".new"
        im.resize(size, Image.LANCZOS).save(tmp_path, "WEBP", quality=quality, method=6)
        after = os.path.getsize(tmp_path) / 1024
        if after >= before:
            # 缩了反而更大：保留原图（原编码更省），只在超过尺寸上限时报告，由人决定
            os.remove(tmp_path)
            kept += 1
            print(f"  {r['name']:24s} {w}×{h} 跳过：q{quality} 重存 {after:.0f}KB ≥ 原图 {before:.0f}KB（保留原图）")
            continue
        os.replace(tmp_path, path)
        saved += before - after
        print(f"  {r['name']:24s} {w}×{h} → {size[0]}×{size[1]}  {before:.0f}KB → {after:.0f}KB")
    print(f"[shrink] 合计省 {saved:.0f}KB（跳过 {kept} 张）；旧图备份 {backup}")


if __name__ == "__main__":
    main()
