#!/usr/bin/env python3
"""地图底图手机档（-sm 640×360）：map-cXX-YY 与 abyss-bg-XX 两族。

为什么需要：
  三族底图（map-cXX-YY / abyss-bg-XX / chapter-XX）都是 1280×720，且**都画进同一个「地面层」**（`render.js` 的 GROUND_LAYER_SCALE=0.5，
  2400 世界宽 → 1200 像素地面层；`resolveMapBackgroundName` 的深层分支返回的也是 abyss-bg-XX，
  走的是同一个 `getGroundLayer`）。桌面 1046 CSS 宽的视口正好吃得下 1280 这一档；
  但手机画布只有 372 CSS 宽、且 `dpr` 被写死 ≤1，屏幕最终只有 372 个像素采样 —— 1280 是 3.4 倍冗余。
  0.11.370 先做了 50 张主线底图（4.9MB → 1.6MB）；0.11.372 补上 4 张深层底图（315KB → 86KB）；
  0.11.373 补上 10 张章节回退图 chapter-XX（1.08MB → 340KB）。

做法：
  等比缩到 640×360（仍是屏幕需求 372 的 1.7 倍，留缩放/相机余量），WEBP q80。
  命名在原文件名后加 `-sm`：`map-c03-04.webp` → `map-c03-04-sm.webp`、`abyss-bg-04.webp` → `abyss-bg-04-sm.webp`。
  与 `shrink-icons.py` 同一条保护：**只有更小才落盘**，且默认只写不删。

用法：
  python3 tools/gen-map-sm.py --check    # 只校验（缺档/尺寸不符/比原图大 → 判红）
  python3 tools/gen-map-sm.py --apply    # 生成缺失的档并打印体积对比
  python3 tools/gen-map-sm.py --apply --json
"""
import argparse
import json
import sys
from pathlib import Path

ASSETS = Path(__file__).resolve().parent.parent / "game" / "assets"
MAX_W, MAX_H = 640, 360
QUALITY = 80


# 两族底图共用同一档：都属于「画进 1200px 地面层」的背景，屏幕需求一致。
PATTERNS = ("map-c*-*.webp", "abyss-bg-*.webp", "chapter-*.webp")


def targets():
    found = []
    for pattern in PATTERNS:
        found.extend(p for p in ASSETS.glob(pattern) if not p.stem.endswith("-sm"))
    return sorted(found)


def sm_path(src: Path) -> Path:
    return src.with_name(f"{src.stem}-sm.webp")


def inspect(src: Path):
    """返回 (状态, 信息)：状态 ok/missing/oversize/bigger/error。"""
    try:
        from PIL import Image
    except ImportError:  # pragma: no cover
        return "error", "缺少 Pillow（pip install pillow）"
    out = sm_path(src)
    if not out.exists():
        return "missing", "缺 sm 档"
    try:
        with Image.open(src) as im, Image.open(out) as sm:
            if sm.width > MAX_W or sm.height > MAX_H:
                return "oversize", f"sm {sm.width}×{sm.height} 超过 {MAX_W}×{MAX_H}"
            if out.stat().st_size >= src.stat().st_size:
                return "bigger", f"sm {out.stat().st_size}B 不小于原图 {src.stat().st_size}B"
            return "ok", f"{im.width}×{im.height} {src.stat().st_size}B → {sm.width}×{sm.height} {out.stat().st_size}B"
    except Exception as error:  # noqa: BLE001
        return "error", str(error)


def make(src: Path):
    from PIL import Image

    out = sm_path(src)
    with Image.open(src) as im:
        im = im.convert("RGB")
        scale = min(MAX_W / im.width, MAX_H / im.height, 1.0)
        size = (max(1, round(im.width * scale)), max(1, round(im.height * scale)))
        small = im.resize(size, Image.LANCZOS)
        tmp = out.with_suffix(".tmp.webp")
        small.save(tmp, "WEBP", quality=QUALITY, method=6)
    # 只有更小才落盘（原图可能本就是更省的编码）
    if tmp.stat().st_size >= src.stat().st_size:
        tmp.unlink()
        return "kept", "sm 不会更小，保留原图（不生成 sm）"
    tmp.replace(out)
    return "made", f"{size[0]}×{size[1]} {out.stat().st_size}B"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--json", action="store_true")
    args = ap.parse_args()
    if not args.check and not args.apply:
        ap.error("需要 --check 或 --apply")

    files = targets()
    if not files:
        print("[map-sm] FAIL 没找到任何底图（map-c* / abyss-bg-* / chapter-*）")
        return 1

    report = []
    bad = 0
    total_src = total_sm = 0
    for src in files:
        if args.apply:
            status, info = make(src)
            if status == "kept":
                status, info = inspect(src)
        else:
            status, info = inspect(src)
        if status in ("ok",):
            total_src += src.stat().st_size
            out = sm_path(src)
            if out.exists():
                total_sm += out.stat().st_size
        else:
            bad += 1
        report.append({"file": src.name, "status": status, "info": info})

    if args.json:
        print(json.dumps({"count": len(files), "bad": bad, "items": report}, ensure_ascii=False, indent=2))
    else:
        for item in report:
            if item["status"] != "ok" or args.apply:
                print(f"[map-sm] {item['status']:<8} {item['file']}  {item['info']}")
        if total_src:
            print(
                f"[map-sm] {len(files)} 张 · 原图 {total_src / 1024:.0f}KB · sm {total_sm / 1024:.0f}KB "
                f"（-{(1 - total_sm / total_src) * 100:.0f}%）"
            )
    if args.check and bad:
        print(f"[map-sm] FAIL {bad} 张不合格")
        return 1
    if args.check:
        print("[map-sm] PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
