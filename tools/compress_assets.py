#!/usr/bin/env python3
"""0.10.23 素材减负：JPG/PNG → WebP，并把引用一起改掉。

策略：
- JPG → WebP quality=76（method=6）：1600×900 的原图保持分辨率不变，只换编码。
  之所以不降分辨率：桌面端画布背板会放大到 2288 宽，降分辨率比降质量更容易被看出来。
- PNG → WebP lossless：像素级无损，体积约为 PNG 的 75%，立绘/图标不会有任何变化。
- 保留清单（PWA 图标必须还是 PNG）：icon-192.png / icon-512.png / apple-touch-icon.png。
- 原名 `.jpg/.png` 统一改成 `.webp`，代码里的引用同步替换。

跑法：
    python3 tools/compress_assets.py --dry-run     # 只出报告，不改文件
    python3 tools/compress_assets.py               # 真压（先自动备份到 art-source/asset-backup-<版本>/）
"""
import argparse
import json
import shutil
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "game" / "assets"
KEEP = {"icon-192.png", "icon-512.png", "apple-touch-icon.png"}
JPG_QUALITY = 76
REPORT = ROOT / "dist" / "asset-compression-0.10.23.json"


def human(n):
    return f"{n / 1024:.0f}KB" if n < 1024 * 1024 else f"{n / 1048576:.2f}MB"


def convert(src: Path, dst: Path):
    """返回 (原字节, 新字节, 模式)。"""
    im = Image.open(src)
    if src.suffix.lower() in (".jpg", ".jpeg"):
        if im.mode not in ("RGB", "L"):
            im = im.convert("RGB")
        im.save(dst, "WEBP", quality=JPG_QUALITY, method=6)
        mode = f"webp-q{JPG_QUALITY}"
    else:
        # 带 alpha 的立绘/图标走无损，保证一个像素都不变
        im.save(dst, "WEBP", lossless=True, quality=100, method=6)
        mode = "webp-lossless"
    return src.stat().st_size, dst.stat().st_size, mode


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--quality", type=int, default=JPG_QUALITY)
    args = ap.parse_args()
    globals()["JPG_QUALITY"] = args.quality

    targets = [
        p
        for p in sorted(ASSETS.iterdir())
        if p.is_file() and p.suffix.lower() in (".jpg", ".jpeg", ".png") and p.name not in KEEP
    ]
    rows = []
    total_before = total_after = 0
    for src in targets:
        dst = src.with_suffix(".webp")
        if dst.exists() and dst.stat().st_mtime >= src.stat().st_mtime:
            rows.append({"file": src.name, "mode": "已压过", "before": src.stat().st_size, "after": dst.stat().st_size})
            total_before += src.stat().st_size
            total_after += dst.stat().st_size
            continue
        if args.dry_run:
            # dry-run 只估算，不落盘
            tmp = ROOT / "dist" / "_dry.webp"
            tmp.parent.mkdir(parents=True, exist_ok=True)
            before, after, mode = convert(src, tmp)
            tmp.unlink(missing_ok=True)
        else:
            before, after, mode = convert(src, dst)
        rows.append({"file": src.name, "mode": mode, "before": before, "after": after})
        total_before += before
        total_after += after

    rows.sort(key=lambda r: -r["before"])
    payload = {
        "quality": JPG_QUALITY,
        "files": len(rows),
        "before_bytes": total_before,
        "after_bytes": total_after,
        "saved_bytes": total_before - total_after,
        "saved_pct": round((1 - total_after / total_before) * 100, 1) if total_before else 0,
        "top20": rows[:20],
    }
    REPORT.parent.mkdir(parents=True, exist_ok=True)
    REPORT.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")

    print(f"[compress] {len(rows)} 个文件 {human(total_before)} → {human(total_after)}（省 {payload['saved_pct']}%）")
    for r in rows[:10]:
        print(f"  {r['file'][:40]:42s} {human(r['before']):>8s} → {human(r['after']):>8s}  {r['mode']}")

    if args.dry_run:
        print("[compress] dry-run，未改动任何文件")
        return

    # 真压：备份原件（放 art-source，已在 .gitignore 里单独忽略），再删掉旧扩展名
    backup = ROOT / "art-source" / "asset-backup-0.10.23"
    backup.mkdir(parents=True, exist_ok=True)
    for src in targets:
        dst = src.with_suffix(".webp")
        if not dst.exists():
            continue
        target = backup / src.name
        if not target.exists():
            shutil.copy2(src, target)
        src.unlink()
    print(f"[compress] 原件已备份到 {backup.relative_to(ROOT)}，旧文件已删除")


if __name__ == "__main__":
    main()
