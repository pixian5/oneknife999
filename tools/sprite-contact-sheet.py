#!/usr/bin/env python3
"""0.11.363：立绘样张回归图（sprite contact sheet）

背景（为什么需要）
- 0.11.359–0.11.362 四轮修立绘缺陷（白方块 / 暗到只剩名字条 / 整块场景背景 / 深色残留照片块），
  每一轮都是「进游戏、走到某个章节、实拍截图、逐张点开」才发现的，取证成本高且容易漏章节。
- 更关键的是：0.11.362 那三只「深色残留」在 `check:sprites` 的三个口径（近白 / 对比度 / 覆盖率）
  里**全部合格**（覆盖率只有 0.44–0.51），是跨色系实拍才露馅的 —— 说明还缺一个口径。

本工具的主产出是**样张图**：把每只怪的 idle 立绘合成到它「最差对比度章节」的真实 ground 底色上
（= 玩家实际看到的画面），拼成分页总览 PNG，并在格子上标出四项指标，按风险分降序排列 ——
最可疑的排第一页第一格。一页 36 格（6×6），1024 宽的屏幕也能一眼扫完；需要看清细节时再单张点开。

四个指标（前三项与 check:sprites 守卫同口径，第四项是本工具新增的「辅助」指标）：
- W 近白占比（白底残留）
- C 对比度（合成到章节 ground 后取最差章节）
- V 覆盖率（不透明像素占 bbox）
- R 矩形边框度（bbox 最外 2px 环上的不透明占比；翼展/巨尾类会天然偏高，**只作人眼参考，不当门禁**）

⚠ 记录一次失败的门禁尝试（0.11.363）：本来想把 R 做成守卫的第四口径（设想去抓「照片块残留」），
实测**抓不住** —— 修前那四只带照片背景的立绘 R 只有 0.26–0.51（沙魂亡灵 0.51 / 残甲尸兵 0.40 /
焦土鸦王 0.26 / 热浪妖 0.32），因为照片边缘是软的、bbox 由角色本体决定，环上并不满。
所以 R 保留为样张上的参考列，`check:sprites` 不加这条门禁；这一类缺陷目前**只能靠看样张**发现。

用法
- `python3 tools/sprite-contact-sheet.py`            出图 + 打印指标表（JSON 到 dist/sprite-sheet/report.json）
- `python3 tools/sprite-contact-sheet.py --top 12`   只统计并打印风险最高的 12 只
- `python3 tools/sprite-contact-sheet.py --no-sheet` 只算指标不出图（快）
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
from glob import glob

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, "game", "assets")
MAPS = os.path.join(ROOT, "game", "src", "maps.js")
OUT_DIR = os.path.join(ROOT, "dist", "sprite-sheet")

FONT_CANDIDATES = [
    "/usr/share/fonts/opentype/noto/NotoSerifCJK-Bold.ttc",
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc",
    "/usr/share/fonts/truetype/arphic/uming.ttc",
]

# 阈值（与 check-sprites.mjs 的口径对齐，另加矩形边框度）
WHITE_FAIL = 0.08  # 近白占比
CONTRAST_WARN = 1.35  # 对比度警告线
COVERAGE_FAIL = 0.9  # 不透明像素占 bbox 比例
RING_WARN = 0.55  # bbox 外环不透明占比的「偏高」参考线（只用于排序与标红，不做门禁，见文件头说明）


def hex_rgb(s: str) -> tuple[int, int, int]:
    s = s.strip().lstrip("#")
    return (int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16))


def rel_lum(c: tuple[int, int, int]) -> float:
    def ch(v: int) -> float:
        v = v / 255.0
        return v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4

    r, g, b = (ch(x) for x in c)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contrast(a: tuple[int, int, int], b: tuple[int, int, int]) -> float:
    la, lb = rel_lum(a), rel_lum(b)
    hi, lo = max(la, lb), min(la, lb)
    return (hi + 0.05) / (lo + 0.05)


def chapter_grounds():
    """从 maps.js 抽「章节名 / 地面底色 / 怪物名单 / 首领名」。"""
    src = open(MAPS, encoding="utf-8").read()
    out = []
    for m in re.finditer(
        r'\{\s*name:\s*"([^"]+)",\s*short:\s*"[^"]+".*?ground:\s*"([^"]+)".*?monsters:\s*\[([^\]]*)\].*?boss:\s*"([^"]+)"',
        src,
        re.S,
    ):
        mons = re.findall(r'"([^"]+)"', m.group(3))
        out.append((m.group(1), hex_rgb(m.group(2)), mons, m.group(4)))
    # 兼容没有 boss 字段的写法：保底三种长度，调用方按位置取
    return [row if len(row) == 4 else (row[0], row[1], row[2], "") for row in out]


def bbox_of(im: Image.Image):
    """不透明像素的包围盒（alpha >= 24 视为不透明，避免半透明羽化边撑大 bbox）。"""
    alpha = im.getchannel("A").point(lambda v: 255 if v >= 24 else 0)
    return alpha.getbbox()


# 每个美术族：文件名正则 + 归属章节的判定方式
FAMILIES = {
    # 怪物：`monster-full-<名字>-idle.webp`，归属章节看 CHAPTERS[*].monsters
    "monster": {"pattern": r"monster-full-(.+)-idle\.webp$", "glob": "monster-full-*-idle.webp", "match": "monster"},
    # 首领：`boss-full-<名字>.webp`（idle，另有 -attack/-walk/-hit 帧），归属章节看 CHAPTERS[*].boss
    "boss": {"pattern": r"boss-full-(.+?)(?:-idle)?\.webp$", "glob": "boss-full-*.webp", "match": "boss"},
    # 图标/道具/角色立绘：不挂章节，统一合成到 UI 面板底色（玩家在技能槽、背包、商店里看到的底）
    # 0.11.365：这一族此前同样零体检；白底 / 整块照片背景 在图标上就是一个白方块/小照片。
    "icons": {
        "pattern": r"(.+)\.(?:webp|png)$",
        "glob": [
            "skill-*.webp",
            "status-*.webp",
            "equip-*.webp",
            "goods-*.webp",
            "panel-*.webp",
            "prop-*.webp",
            "currency-*.webp",
            "btn-*.webp",
            "hero-*.webp",
            "player-*.webp",
        ],
        "match": "fixed",
        "bg": "#1b1a20",  # UI 面板/格子底色
        "cell": 128,
    },
}


def measure(path: str, grounds, family: str = "monster"):
    """返回单张立绘的全部指标（含最差对比度章节）。"""
    spec = FAMILIES[family]
    fixed_bg = hex_rgb(spec["bg"]) if spec.get("bg") else None
    name = re.match(spec["pattern"], os.path.basename(path)).group(1)
    if family == "boss":
        name = re.sub(r"-(attack|walk|hit)$", "", name)
    bare = name.replace("精英-", "").replace("深层-", "")
    im = Image.open(path).convert("RGBA")
    px = im.load()
    w, h = im.size
    bbox = bbox_of(im)
    if not bbox:
        return {
            "name": name,
            "file": os.path.basename(path),
            "empty": True,
            "risk": 999,
            "white": 1.0,
            "contrast": 1.0,
            "coverage": 1.0,
            "ring": 1.0,
            "chapter": "-",
            "ground": "#000000",
        }

    # 1) 近白占比（不透明像素里 RGB>=235 的比例）—— 与 fix-white-bg-sprites.py 同口径
    opaque = 0
    near_white = 0
    for y in range(bbox[1], bbox[3], 2):
        for x in range(bbox[0], bbox[2], 2):
            r, g, b, a = px[x, y]
            if a < 24:
                continue
            opaque += 1
            if r >= 235 and g >= 235 and b >= 235:
                near_white += 1
    white = near_white / max(1, opaque)

    # 2) 覆盖率（采样点里不透明占比，分母是 bbox 面积）—— 带场景背景时为 0.9+
    bx0, by0, bx1, by1 = bbox
    samples = 0
    opaque_in_bbox = 0
    for y in range(by0, by1, 2):
        for x in range(bx0, bx1, 2):
            samples += 1
            if px[x, y][3] >= 24:
                opaque_in_bbox += 1
    coverage = opaque_in_bbox / max(1, samples)

    # 3) 矩形边框度：bbox 最外 2px 环上的不透明占比（逐像素，不采样，环本身很薄）
    ring_total = 0
    ring_opaque = 0
    for x in range(bx0, bx1):
        for y in (by0, by0 + 1, by1 - 2, by1 - 1):
            ring_total += 1
            if px[x, y][3] >= 24:
                ring_opaque += 1
    for y in range(by0, by1):
        for x in (bx0, bx0 + 1, bx1 - 2, bx1 - 1):
            ring_total += 1
            if px[x, y][3] >= 24:
                ring_opaque += 1
    ring = ring_opaque / max(1, ring_total)

    # 4) 对比度：合成到所属章节的 ground 上取最差（icons 族用固定 UI 面板底色）
    if fixed_bg is not None:
        targets = [("UI 面板", fixed_bg)]
    elif family == "boss":
        # 首领名可能带前缀（如「深层·灰烬霸主」），用双向包含匹配
        targets = [(cname, g) for cname, g, _mons, bname in grounds if bname and (bare in bname or bname in bare)]
        if not targets and grounds:
            # 不在章节首领表里的（手工图首领 `裂碑领主` 属 ash_outskirts，与灰烬边境同 ground #21362a）
            # 兜底到第一章底色，别让对比度退化成 99（那样守卫与样张都看不出问题）
            targets = [("灰烬边境（手工图）", grounds[0][1])]
    else:
        targets = [(cname, g) for cname, g, mons, _b in grounds if any(bare == x or bare in x or x in bare for x in mons)]
    worst = (99.0, "-", (0, 0, 0))
    for cname, bg in targets:
        vals = []
        for y in range(by0, by1, 2):
            for x in range(bx0, bx1, 2):
                r, g, b, a = px[x, y]
                if a < 120:
                    continue
                comp = (
                    int(r * a / 255 + bg[0] * (1 - a / 255)),
                    int(g * a / 255 + bg[1] * (1 - a / 255)),
                    int(b * a / 255 + bg[2] * (1 - a / 255)),
                )
                vals.append(contrast(comp, bg))
        if vals and sum(vals) / len(vals) < worst[0]:
            worst = (sum(vals) / len(vals), cname, bg)

    # 5) 风险分：各口径「离失败线多远」归一化后取最大，越大越可疑
    risk = max(
        white / WHITE_FAIL,
        (CONTRAST_WARN - min(worst[0], CONTRAST_WARN)) / CONTRAST_WARN + (0.0 if worst[0] >= CONTRAST_WARN else 1.0),
        coverage / COVERAGE_FAIL,
        ring / RING_WARN,
    )
    return {
        "name": name,
        "file": os.path.basename(path),
        "bbox": [bx0, by0, bx1, by1],
        "white": round(white, 4),
        "contrast": round(min(worst[0], 99.0), 3),
        "coverage": round(coverage, 3),
        "ring": round(ring, 3),
        "chapter": worst[1],
        "ground": "#%02x%02x%02x" % worst[2],
        "risk": round(risk, 3),
    }


def load_font(size: int):
    for p in FONT_CANDIDATES:
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except OSError:
                continue
    return ImageFont.load_default()


def build_sheet(rows, scale=1.25, cols=6, rows_per_page=6, side=160, title="立绘样张", prefix="contacts"):
    """按传入顺序（风险降序）拼页，返回生成的文件列表。

    `side` 是该族素材的原始边长（怪物 160 / 首领 256），保证放大倍数一致、不拉伸。
    """
    os.makedirs(OUT_DIR, exist_ok=True)
    cell_w = int(side * scale)
    cell_h = int(side * scale)
    label_h = 34
    gap = 6
    pad = 10
    page_w = pad * 2 + cols * cell_w + (cols - 1) * gap
    page_h = pad * 2 + rows_per_page * (cell_h + label_h + gap) + 18
    f_title = load_font(20)
    f_label = load_font(13)
    f_metric = load_font(12)

    per_page = cols * rows_per_page
    pages = [rows[i : i + per_page] for i in range(0, len(rows), per_page)]
    files = []
    for pi, page in enumerate(pages, 1):
        canvas = Image.new("RGB", (page_w, page_h), (24, 22, 26))
        d = ImageDraw.Draw(canvas)
        d.text(
            (pad, pad),
            f"{title} 第 {pi}/{len(pages)} 页 · 共 {len(rows)} 只 · 按风险分降序 · 底色=最差章节 ground",
            font=f_title,
            fill=(235, 232, 226),
        )
        for idx, r in enumerate(page):
            cx = pad + (idx % cols) * (cell_w + gap)
            cy = pad + 24 + (idx // cols) * (cell_h + label_h + gap)
            bg = hex_rgb(r["ground"]) if r["ground"] != "-" else (0, 0, 0)
            cell = Image.new("RGB", (cell_w, cell_h), bg)
            im = Image.open(os.path.join(ASSETS, r["file"])).convert("RGBA").resize(
                (cell_w, cell_h), Image.LANCZOS
            )
            cell.paste(im, (0, 0), im)
            canvas.paste(cell, (cx, cy))
            # 指标行：白色残留 / 对比度 / 覆盖率 / 边框度，超阈值的标红
            d.rectangle([cx, cy + cell_h, cx + cell_w, cy + cell_h + label_h], fill=(18, 16, 20))
            name = r["name"][:11]
            d.text((cx + 3, cy + cell_h + 1), f"{idx + 1}. {name}", font=f_label, fill=(236, 233, 227))

            def col(val, fail):
                return (255, 96, 96) if val >= fail else (150, 214, 160)

            x = cx + 3
            y = cy + cell_h + 18
            for text, color in (
                (f"W{r['white'] * 100:.0f}", col(r["white"], WHITE_FAIL)),
                (f"C{r['contrast']:.2f}", (255, 96, 96) if r["contrast"] < 1.12 else ((240, 210, 120) if r["contrast"] < CONTRAST_WARN else (150, 214, 160))),
                (f"V{r['coverage']:.2f}", col(r["coverage"], COVERAGE_FAIL)),
                (f"R{r['ring']:.2f}", col(r["ring"], RING_WARN)),
            ):
                d.text((x, y), text, font=f_metric, fill=color)
                x += d.textlength(text, font=f_metric) + 8
        path = os.path.join(OUT_DIR, f"{prefix}-{pi}.png")
        canvas.save(path)
        files.append(path)
    return files


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--top", type=int, default=0, help="只打印前 N 只")
    ap.add_argument("--no-sheet", action="store_true", help="只算指标不出图")
    ap.add_argument("--json", action="store_true", help="只输出 JSON")
    ap.add_argument("--family", default="monster", choices=sorted(FAMILIES), help="美术族：monster（默认）/ boss")
    args = ap.parse_args()

    fam = FAMILIES[args.family]
    grounds = chapter_grounds()
    # glob 允许是字符串或字符串列表（icons 族由多类前缀组成）
    patterns = fam["glob"] if isinstance(fam["glob"], list) else [fam["glob"]]
    paths = sorted({p for pat in patterns for p in glob(os.path.join(ASSETS, pat))})
    if args.family == "boss":
        # 只取 idle 帧（`boss-full-<名>.webp`），跳过 -attack/-walk/-hit
        paths = [p for p in paths if not re.search(r"-(attack|walk|hit)\.webp$", os.path.basename(p))]
    if not paths:
        print(f"[sheet] 没找到 {fam['glob']}", file=sys.stderr)
        return 2
    rows = [measure(p, grounds, args.family) for p in paths]
    rows.sort(key=lambda r: -r["risk"])

    n_ring = sum(1 for r in rows if r["ring"] >= RING_WARN)
    n_white = sum(1 for r in rows if r["white"] >= WHITE_FAIL)
    n_cover = sum(1 for r in rows if r["coverage"] >= COVERAGE_FAIL)
    n_dark = sum(1 for r in rows if r["contrast"] < 1.12)
    n_warn = sum(1 for r in rows if 1.12 <= r["contrast"] < CONTRAST_WARN)

    if not args.json:
        print(
            f"[sheet] 立绘 {len(rows)} 只 | 超阈值：白底 {n_white} / 覆盖率 {n_cover} / 边框度 {n_ring} / "
            f"过暗(<1.12) {n_dark} / 偏暗(1.12–1.35) {n_warn}"
        )
        print(f"[sheet] 边框度 R 最高：{rows[0]['ring']:.2f}（{rows[0]['name']}），参考线 {RING_WARN}（非门禁）")
        show = rows[: args.top] if args.top else rows[:15]
        for r in show:
            print(
                f"  {r['risk']:5.2f}  {r['name']:<12} W{r['white'] * 100:5.1f}%  C{r['contrast']:5.2f}  "
                f"V{r['coverage']:.2f}  R{r['ring']:.2f}  {r['chapter']} {r['ground']}"
            )

    os.makedirs(OUT_DIR, exist_ok=True)
    payload = {
        "total": len(rows),
        "thresholds": {
            "white": WHITE_FAIL,
            "contrastWarn": CONTRAST_WARN,
            "contrastFail": 1.12,
            "coverage": COVERAGE_FAIL,
            "ringWarn": RING_WARN,
        },
        "counts": {"white": n_white, "coverage": n_cover, "ring": n_ring, "dark": n_dark, "dim": n_warn},
        "rows": rows,
    }
    report_name = "report.json" if args.family == "monster" else f"report-{args.family}.json"
    with open(os.path.join(OUT_DIR, report_name), "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=1)

    # --json 给守卫消费：只往 stdout 打一行 JSON（check-sprites.mjs 就是这么解析的）
    if args.json:
        print(json.dumps(payload, ensure_ascii=False))
        return 0

    if not args.no_sheet:
        # 首领画布 256、怪物 160；文件名前缀按族区分，避免两族互相覆盖
        is_boss = args.family == "boss"
        is_icons = args.family == "icons"
        files = build_sheet(
            rows,
            side=fam.get("cell", 256 if is_boss else 160),
            cols=8 if is_icons else 6,
            rows_per_page=8 if is_icons else 6,
            scale=1.0 if is_icons else 1.25,
            title="图标/角色立绘样张" if is_icons else ("首领立绘样张" if is_boss else "立绘样张"),
            prefix="icons" if is_icons else ("boss" if is_boss else "contacts"),
        )
        print(f"[sheet] 出图 {len(files)} 页 → {OUT_DIR}/")
        for p in files:
            print(f"  {os.path.relpath(p, ROOT)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
