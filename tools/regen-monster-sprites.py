#!/usr/bin/env python3
"""0.11.359：用 GLM/CogView 重新生成「白底/黑剪影」怪物立绘，并派生四帧。

背景（真实可见缺陷）
- 深层 6 只怪（镇国妖师 / 虚空影 / 潮骨水鬼 / 禁区猎杀者 / 魔血骑 / 堕神卫）的 24 张立绘
  在源头就是「整块白底 + 黑剪影」：透明像素只抠掉了四角，主体周围是实心白。
  渲染层直接 drawImage，玩家在深层看到的是**白方块**（实测 F240/F300 截图可见）。
- 这 6 只的图都来自 2026-12-02 的 WebP 批次，源 PNG 同样白底，不能靠格式转换救。
- 单纯的「白底 → 透明」对黑剪影型（镇国妖师 / 虚空影）无效：抠完只剩一团纯黑，在深色地图上不可见。
  因此改用项目既有的 CogView 管线重新生成（用户要求：美术素材只用 GLM/CogView Key，禁用内置 image_gen）。

流程
1. 按 `docs/20261122-0240-46怪原画生成规格书-GLM.md` 的 PROMPT 调 `cogview-3-flash`（绿底 #00FF00）；
2. `tools/cogview_clean.py` 清掉右下角「AI生成」水印；
3. 从四边 flood fill「深绿背景」并置透明（保留主体上的亮绿能量光效，只吃掉脏绿底）；
4. 边缘 despill 压绿，避免残绿边；
5. 裁透明边 → 高度缩到 152 → 160×160 底板；
6. 同一张图写入 idle / walk / attack / hit 四帧。

为什么四帧共用一张：既有 `drawEntity` 已有程序化动作（呼吸浮动 / 前摇压低 / 出手前扑 / 受击抖动 + 前倾），
而 AI 逐帧独立生成会让同一个怪在 attack 帧「换脸」，比程序化变换更伤观感。

用法
- `python3 tools/regen-monster-sprites.py --names 镇国妖师,虚空影`（默认 6 只全做）
- `--dry-run` 只生成到 tmp 不写回；`--from-raw` 复用 tmp/monster-raw 里已下载的原图。
原图先备份到 `tmp/sprite-backup-<时间戳>/`。
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import time
import urllib.request
from collections import deque
from datetime import datetime

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, "game", "assets")
RAW = os.path.join(ROOT, "tmp", "monster-raw")
SPEC = os.path.join(ROOT, "docs", "20261122-0240-46怪原画生成规格书-GLM.md")
ENV = os.path.expanduser("~/.config/oneknife999/zhipu.env")
FRAMES = ["idle", "walk", "attack", "hit"]

DEFAULT_NAMES = ["镇国妖师", "虚空影", "潮骨水鬼", "禁区猎杀者", "魔血骑", "堕神卫"]
# 0.11.364：首领族默认只处理样张扫出的废图（主体丢失/被裁）
BOSS_DEFAULT_NAMES = ["星陨邪神", "沧海妖皇", "神魔战皇", "焚天魔尊"]


def api_key() -> str:
    key = os.environ.get("GLM_API_KEY") or os.environ.get("ZHIPU_API_KEY")
    if key:
        return key
    if os.path.exists(ENV):
        for line in open(ENV, encoding="utf-8"):
            if "=" in line and line.strip().upper().startswith(("GLM_API_KEY", "ZHIPU_API_KEY")):
                return line.split("=", 1)[1].strip().strip('"').strip("'")
    raise SystemExit("缺少 GLM_API_KEY（环境变量或 ~/.config/oneknife999/zhipu.env）")


# 0.11.363：规格书（docs/20261122-0240-46怪原画生成规格书-GLM.md）只覆盖最早的 46 只，
# 后续补进来的怪查不到 PROMPT 时，原来的兜底是把中文名直接丢给模型（`f"{name}, dark fantasy monster"`），
# 出来的东西和现有立绘毫无关系。这里给需要重生成的怪补英文描述（按现有立绘外观写，保证换图后风格延续）。
PROMPT_EXTRA = {
    "沙魂亡灵": (
        "an ancient desert warlord mummy, skeletal skull face with golden glowing eye sockets, "
        "body wrapped in tattered sand-colored bandages and ragged cloth streamers, holding a gnarled bone staff, "
        "golden sand dust aura swirling around the body, dark fantasy game sprite"
    ),
    "焦土鸦王": (
        "a giant corrupted raven king, black feathered humanoid-crow body with charred dark red crest, "
        "hooked black beak, tattered wings half spread, burning embers and ash floating around, "
        "dark fantasy game sprite"
    ),
    # 0.11.364：首领立绘族——样张（`npm run sprites:sheet -- --family boss`）扫出 4 张废图：
    # 星陨邪神只剩一颗紫晶+暗骷髅、沧海妖皇只剩一把镰刃、神魔战皇只剩一颗骷髅球、焚天魔尊只剩半边龙翼。
    # 这 4 张的主体在源头就丢了/被裁，只能重生成。
    "星陨邪神": (
        "a colossal star-fallen evil deity, full body standing figure, obsidian black star-metal armor with cracked plates "
        "revealing glowing violet cosmic energy inside, jagged amethyst crystal spikes growing from shoulders and back, "
        "horned skull-like helm with blazing purple eye sockets, tattered dark violet cape, faint starfield aura, "
        "strong violet rim light along the silhouette, dark fantasy game sprite"
    ),
    "沧海妖皇": (
        "a deep sea dragon emperor, one single solid standing humanoid figure, thick jade-green scaled armor plating, "
        "dragon head with glowing cyan eyes and coral crown, heavy cape of flowing water, massive clawed hands, arms at sides, "
        "single connected silhouette, strong cyan rim light, dark fantasy game sprite, isolated on flat white background, "
        "no weapon, no scenery, full body head to feet"
    ),
    "神魔战皇": (
        "a towering god-demon war emperor, one single solid standing humanoid figure, massive black and gold spiked plate armor "
        "covering the whole body, horned great helm with a burning skull visage and amber glowing eyes, heavy clawed gauntlets, "
        "arms at sides, amber molten cracks glowing through the armor seams, dark crimson cape behind, "
        "single connected silhouette, strong warm amber rim light, dark fantasy game sprite, "
        "isolated on flat white background, no weapon, no scenery, full body head to feet"
    ),
    "焚天魔尊": (
        "an inferno demon lord, full body standing figure with huge bat wings spread wide, black-red scaled hide, "
        "crown of curved burning horns, four glowing orange eyes, molten lava cracks running across chest and arms, "
        "clawed feet planted, embers and fire wisps rising, "
        "strong orange rim light along the silhouette, dark fantasy game sprite"
    ),
    "地宫龙君": (
        "an underground dragon lord, one single solid standing humanoid figure, heavy bronze and jade scaled plate armor "
        "over the whole body, dragon-headed helm with curved horns and glowing amber eyes, thick pauldrons, layered scale skirt, "
        "arms at sides, single connected silhouette, bright golden bronze trim catching the light, "
        "strong warm amber rim light along the outline, dark fantasy game sprite, "
        "isolated on flat white background, no weapon, no scenery, full body head to feet"
    ),
    "玄烬帝尊": (
        "an ember emperor, one single solid standing regal humanoid figure, charred black ornate imperial armor with molten gold "
        "cracks glowing across the chest, tall jagged ember crown, burning amber eyes behind a dark mask, tattered burnt-gold robe, "
        "arms at sides, single connected silhouette, glowing embers drifting, strong warm gold rim light along the outline, "
        "dark fantasy game sprite, isolated on flat white background, no weapon, no scenery, full body head to feet"
    ),
    "热浪妖": (
        "a humanoid fire elemental made of living flame, hollow burning eyes, flame hair streaming upward, "
        "arms of molten fire, lower body dissolving into fire, dark fantasy game sprite"
    ),
}


def prompt_for(name: str) -> str:
    spec = open(SPEC, encoding="utf-8").read()
    m = re.search(rf"\d+\. \*\*{re.escape(name)}\*\* — PROMPT: (.+)", spec)
    body = m.group(1).strip() if m else PROMPT_EXTRA.get(name) or f"{name}, dark fantasy monster"
    return (
        body
        + ", single character isolated cutout, centered, full body from head to feet, "
        + "flat solid pure green chroma-key background #00FF00 filling the whole frame, "
        + "no scenery, no landscape, no ground, no shadow under feet, no frame, no border, "
        + "dark fantasy MMORPG sprite style, highly detailed, no text, no watermark"
    )


def generate(name: str, key: str) -> str:
    os.makedirs(RAW, exist_ok=True)
    # 每次生成先落 -cand.png，由 main 挑出绿幕最好的一张再复制成 -raw.png
    out = os.path.join(RAW, f"{name}-cand.png")
    req = urllib.request.Request(
        "https://open.bigmodel.cn/api/paas/v4/images/generations",
        data=json.dumps({"model": "cogview-3-flash", "prompt": prompt_for(name), "size": "1024x1024"}).encode(),
        headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=180) as resp:
        url = json.load(resp)["data"][0]["url"]
    urllib.request.urlretrieve(url, out)
    return out


def clean_watermark(path: str) -> None:
    """复用 tools/cogview_clean.py 的清理流程（同目录导入，避免复制逻辑）。"""
    import sys

    sys.path.insert(0, os.path.join(ROOT, "tools"))
    import cogview_clean  # noqa: PLC0415

    info = cogview_clean.clean_image(__import__("pathlib").Path(path), None, 95, fallback=True)
    print(f"  [水印] detected={info['detected']} method={info['method']} std {info['band_std_before']}→{info['band_std_after']}")


def cut_background(im: Image.Image, tol: int = 58) -> tuple[Image.Image, int]:
    """按「四角背景色」容差 flood fill 抠底，并做边缘 despill。

    CogView 出来的底色不可控：实测同一批里有深绿(11,40,18)、亮绿(102,170,123)、
    纯白(255,255,255)、浅灰(199,198,196) 四种。硬编码白/绿判定必然漏，
    所以改为以四角 24×24 均值作为背景种子色，用欧氏距离容差判定。
    """
    im = im.convert("RGBA")
    w, h = im.size
    px = im.load()

    def corner_mean(x0: int, y0: int) -> tuple[int, int, int]:
        acc = [0, 0, 0]
        n = 0
        for y in range(y0, y0 + 24):
            for x in range(x0, x0 + 24):
                r, g, b, _a = px[x, y]
                acc[0] += r
                acc[1] += g
                acc[2] += b
                n += 1
        return (acc[0] // n, acc[1] // n, acc[2] // n)

    seeds = [
        corner_mean(0, 0),
        corner_mean(w - 24, 0),
        corner_mean(0, h - 24),
        corner_mean(w - 24, h - 24),
    ]

    def dist2(c: tuple[int, int, int], s: tuple[int, int, int]) -> int:
        return (c[0] - s[0]) ** 2 + (c[1] - s[1]) ** 2 + (c[2] - s[2]) ** 2

    limit = tol * tol

    seen = bytearray(w * h)
    cleared = 0

    def sat(c: tuple[int, int, int]) -> int:
        return max(c) - min(c)

    def flood(is_bg_fn) -> None:
        nonlocal cleared
        queue: deque[tuple[int, int]] = deque()

        def push(x: int, y: int) -> None:
            idx = y * w + x
            if seen[idx] or not is_bg_fn(x, y):
                return
            seen[idx] = 1
            queue.append((x, y))

        for x in range(w):
            push(x, 0)
            push(x, h - 1)
        for y in range(h):
            push(0, y)
            push(w - 1, y)
        # 已透明的像素也是「种子」，好让后一轮从上一轮抠出的空腔继续扩散
        for y in range(h):
            for x in range(w):
                if px[x, y][3] == 0:
                    push(x, y)
        while queue:
            x, y = queue.popleft()
            r, g, b, _a = px[x, y]
            px[x, y] = (r, g, b, 0)
            seen[y * w + x] = 1
            cleared += 1
            if x > 0:
                push(x - 1, y)
            if x + 1 < w:
                push(x + 1, y)
            if y > 0:
                push(x, y - 1)
            if y + 1 < h:
                push(x, y + 1)

    def by_seed(x: int, y: int) -> bool:
        r, g, b, _a = px[x, y]
        return min(dist2((r, g, b), s0) for s0 in seeds) <= limit

    def near_white(x: int, y: int, th: int, st: int) -> bool:
        r, g, b, _a = px[x, y]
        c = (r, g, b)
        return min(c) >= th and sat(c) <= st

    # pass1：四角背景色；pass2/3：被背景色包住的白底（模型常画白色地面光斑）
    flood(by_seed)
    flood(lambda x, y: near_white(x, y, 228, 24))
    flood(lambda x, y: near_white(x, y, 212, 30))

    # despill：紧邻透明区的绿色边缘像素压绿，消掉残绿边
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a == 0 or g <= max(r, b):
                continue
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = x + dx, y + dy
                if 0 <= nx < w and 0 <= ny < h and px[nx, ny][3] == 0:
                    px[x, y] = (r, (r + b) // 2, b, a)
                    break
    return im, cleared


def green_score(im: Image.Image) -> float:
    """绿幕质量：边框上「明显偏绿」像素的占比。

    CogView 经常不完全听话——有时画成雪原、冰原、暗绿林间。边框绿占比低就说明背景不纯，
    这种图硬抠要么抠不干净（残留色块），要么把浅色主体一起吃掉（雪原猎手 cov 0.04 那次事故）。
    """
    im = im.convert("RGB")
    w, h = im.size
    px = im.load()
    edge = []
    for x in range(0, w, 2):
        edge.append(px[x, 0])
        edge.append(px[x, h - 1])
    for y in range(0, h, 2):
        edge.append(px[0, y])
        edge.append(px[w - 1, y])
    hit = sum(1 for r, g, b in edge if g - max(r, b) > 55 and g > 120)
    return hit / len(edge)


def coverage(im: Image.Image) -> float:
    """不透明像素占 bbox 比例（抠好后一般 0.2–0.75；<0.12 基本是把主体抠没了）。"""
    bb = im.getbbox()
    if not bb:
        return 0.0
    crop = im.crop(bb)
    data = list(crop.split()[3].getdata())
    return sum(1 for v in data if v > 40) / len(data)


def remove_enclosed_green(
    im: Image.Image, tol: float = 64.0, min_area: int = 150, flat_std: float = 18.0
) -> tuple[Image.Image, int]:
    """删掉**被主体包住**的平色绿块（边框 flood fill 到不了的地方）。

    典型来源：人物背后还留着一块绿幕（禁区猎杀者两次生成都这样），抠完只见角色背后一块亮绿。
    只删「面积够大 + 颜色很平（std 低）」的绿连通块，保留有渐变的绿色能量光效。
    返回（处理后图像, 清除像素数）——注意 mode 已是 RGBA 时**不**调 convert，否则改动落在副本上。
    """
    from collections import deque

    if im.mode != "RGBA":
        im = im.convert("RGBA")
    w, h = im.size
    px = im.load()
    mask = bytearray(w * h)
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            if g - max(r, b) > 55 and g > 120:
                mask[y * w + x] = 1
    seen = bytearray(w * h)
    removed = 0
    for y0 in range(h):
        for x0 in range(w):
            i0 = y0 * w + x0
            if not mask[i0] or seen[i0]:
                continue
            q = deque([(x0, y0)])
            seen[i0] = 1
            cells = []
            while q:
                x, y = q.popleft()
                cells.append((x, y))
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    nx, ny = x + dx, y + dy
                    if 0 <= nx < w and 0 <= ny < h:
                        ni = ny * w + nx
                        if mask[ni] and not seen[ni]:
                            seen[ni] = 1
                            q.append((nx, ny))
            if len(cells) < min_area:
                continue
            vals_g = [px[x, y][1] for x, y in cells]
            mean = sum(vals_g) / len(vals_g)
            var = sum((v - mean) ** 2 for v in vals_g) / len(vals_g)
            if var**0.5 > flat_std:
                continue  # 有渐变，判为光效
            for x, y in cells:
                r, g, b, _a = px[x, y]
                px[x, y] = (r, g, b, 0)
            removed += len(cells)
    return im, removed


def neutralize_green(im: Image.Image, thresh: int = 18, keep: int = 8) -> tuple[Image.Image, int]:
    """把残留的绿色溢色「去绿」而不是直接删除，避免在人身上抠出洞。

    做法：凡是 `g` 明显压过 `r`/`b` 的像素，把 g 拉回到 max(r,b)+keep，保留亮度和形状。
    用于绿幕背景带渐变的场景（如狼脚下的草地、猎人脚下的雪地反光）——
    这类绿块因为不是平色，`remove_enclosed_green` 会跳过，但直接留着会在暗地图上发光。
    返回（处理后图像, 去绿像素数）。
    """
    if im.mode != "RGBA":
        im = im.convert("RGBA")
    px = im.load()
    w, h = im.size
    n = 0
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            mx = max(r, b)
            if g - mx > thresh and g > 60:
                px[x, y] = (r, min(g, mx + keep), b, a)
                n += 1
    return im, n


def strip_white_bg(im: Image.Image) -> tuple[Image.Image, int]:
    """0.11.363：白底型生成的「白色光晕 + 白边条」清理。

    CogView 有时完全不画绿幕（实测 8 次生成边框绿占比全是 0.00），改画白底，
    而且会在角色周围留一圈**柔和白色光晕**：`cut_background` 的近白 pass（min≥228）只能吃掉
    硬白主体周围，光晕（min 200–228 的过渡带）会整圈留下 —— 在深色地图上就是一圈发光白边；
    若沙尘/地面把光晕围住，四边 flood 也进不去，还会在底部留一条直角白条。

    做法：从四边做**两遍**低阈值中性色 flood（min≥196/sat≤20 → min≥176/sat≤26），
    只吃「连通到画外」的中性亮区，米色绷带（sat≈45）和角色内部的白眼珠都不会被吃掉。
    返回（处理后图像, 清除像素数）。
    """
    if im.mode != "RGBA":
        im = im.convert("RGBA")
    w, h = im.size
    px = im.load()
    total = 0
    for th, st in ((196, 20), (176, 26)):
        seen = bytearray(w * h)
        q: deque[tuple[int, int]] = deque()

        def push(x: int, y: int) -> None:
            i = y * w + x
            if seen[i]:
                return
            r, g, b, a = px[x, y]
            if a == 0:  # 已透明像素只当「通行证」，让 flood 能穿过上一轮抠出的空腔继续扩散
                seen[i] = 1
                q.append((x, y))
                return
            if min(r, g, b) < th or max(r, g, b) - min(r, g, b) > st:
                return
            seen[i] = 1
            q.append((x, y))

        for x in range(w):
            push(x, 0)
            push(x, h - 1)
        for y in range(h):
            push(0, y)
            push(w - 1, y)
        # 已透明像素当作种子，让 flood 从上一轮抠出的空腔继续往里走
        for y in range(h):
            for x in range(w):
                if px[x, y][3] == 0:
                    push(x, y)
        while q:
            x, y = q.popleft()
            r, g, b, _a = px[x, y]
            px[x, y] = (r, g, b, 0)
            total += 1
            for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                if 0 <= nx < w and 0 <= ny < h:
                    push(nx, ny)
    return im, total


def fade_neutral_white(im: Image.Image, th: int = 205, st: int = 20) -> tuple[Image.Image, int]:
    """0.11.363：把**被主体围住**的中性白（白底生成残留在身体与手臂之间的白色云团）直接镂空。

    `strip_white_bg` 的四边 flood 只能吃连通画外的部分；白底型生成常在角色与手臂/武器之间留一团
    白色，四周被米色绷带和沙尘包住，flood 进不去，在深色地图上就是一坨发光白斑。
    `cleanup_residual` 也不能删（它和主体连通）。
    这里按「很亮 + 几乎无彩度」直接置透明：米色绷带 sat≈40+、沙尘 sat≈50+，不会被误伤。
    """
    if im.mode != "RGBA":
        im = im.convert("RGBA")
    px = im.load()
    w, h = im.size
    n = 0
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            if min(r, g, b) >= th and max(r, g, b) - min(r, g, b) <= st:
                px[x, y] = (r, g, b, 0)
                n += 1
    return im, n


def cleanup_residual(im: Image.Image) -> Image.Image:
    """清掉两类抠底残留，避免深层地图上出现「白斑 / 孤立亮块」。

    只删「不与主体连通的小碎块」（如主体旁的孤立亮斑）。
    注意：不做整图纯白清除——虚空影的眼睛就是纯白，会被一起抹掉。
    """
    im = im.convert("RGBA")
    w, h = im.size
    px = im.load()

    # 连通域标记：保留最大块，删除 < 最大块 3% 且 < 全图 0.6% 的碎块
    label = [-1] * (w * h)
    sizes: list[int] = []
    boxes: list[tuple[int, int, int, int]] = []
    for y0 in range(h):
        base = y0 * w
        for x0 in range(w):
            if px[x0, y0][3] == 0 or label[base + x0] != -1:
                continue
            idx = len(sizes)
            stack = [(x0, y0)]
            label[base + x0] = idx
            n = 0
            minx = maxx = x0
            miny = maxy = y0
            while stack:
                x, y = stack.pop()
                n += 1
                minx = min(minx, x)
                maxx = max(maxx, x)
                miny = min(miny, y)
                maxy = max(maxy, y)
                for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                    if 0 <= nx < w and 0 <= ny < h:
                        i2 = ny * w + nx
                        if label[i2] == -1 and px[nx, ny][3] > 0:
                            label[i2] = idx
                            stack.append((nx, ny))
            sizes.append(n)
            boxes.append((minx, miny, maxx, maxy))

    if sizes:
        biggest = max(sizes)
        limit = max(biggest * 0.03, w * h * 0.006)
        for idx, n in enumerate(sizes):
            if n >= limit or n == biggest:
                continue
            minx, miny, maxx, maxy = boxes[idx]
            for y in range(miny, maxy + 1):
                for x in range(minx, maxx + 1):
                    if label[y * w + x] == idx:
                        r, g, b, _a = px[x, y]
                        px[x, y] = (r, g, b, 0)
    return im


def to_sprite(im: Image.Image, canvas: int = 160, body: int = 152) -> Image.Image:
    """裁透明边 → 高度 body → 居中贴到 canvas×canvas（怪物 160/152，首领 256/244）。"""
    bbox = im.getbbox()
    if not bbox:
        raise SystemExit("抠图后整张透明，判定失败")
    crop = im.crop(bbox)
    scale = body / crop.height
    crop = crop.resize((max(1, int(crop.width * scale)), body), Image.LANCZOS)
    out = Image.new("RGBA", (canvas, canvas), (0, 0, 0, 0))
    out.paste(crop, ((canvas - crop.width) // 2, canvas - body), crop)
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--names", default="", help="逗号分隔的名字；留空则用该族默认名单")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--from-raw", action="store_true", help="复用 tmp/monster-raw 里已下载的原图")
    ap.add_argument("--no-clean", action="store_true", help="跳过水印清理（原图已清理过时必须加，否则会误修右下角）")
    ap.add_argument("--tries", type=int, default=4, help="绿幕不达标时的最多生成次数（取边框绿占比最高的一张）")
    ap.add_argument("--min-green", type=float, default=0.6, help="边框绿占比门槛，低于它算「模型没画绿幕」")
    ap.add_argument("--degreen", action="store_true", help="对残留绿溢色做去绿（不加洞），用于渐变型绿底")
    ap.add_argument("--white-glow", action="store_true", help="清白底型生成留下的白色光晕/白边条（从四边低阈值中性色 flood）")
    ap.add_argument("--min-cov", type=float, default=0.12, help="抠完覆盖率下限，低于它算「把主体抠没了」，不写回")
    ap.add_argument("--family", default="monster", choices=["monster", "boss"], help="美术族：monster（160×160，四帧带 -idle） / boss（256×256，idle 无后缀）")
    args = ap.parse_args()

    boss = args.family == "boss"
    # 首领立绘画布 256、主体高 244；怪物沿用 160/152
    canvas_side, body_h = (256, 244) if boss else (160, 152)

    def sprite_file(n: str, frame: str) -> str:
        """族内四帧的落盘路径（首领 idle 是 `boss-full-<名>.webp`，无 -idle 后缀）。"""
        if boss:
            tail = "" if frame == "idle" else f"-{frame}"
            return os.path.join(ASSETS, f"boss-full-{n}{tail}.webp")
        return os.path.join(ASSETS, f"monster-full-{n}-{frame}.webp")

    default_names = BOSS_DEFAULT_NAMES if boss else DEFAULT_NAMES
    names = [n.strip() for n in (args.names or ",".join(default_names)).split(",") if n.strip()]
    key = "" if args.from_raw else api_key()
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    backup = os.path.join(ROOT, "tmp", f"sprite-backup-{stamp}")
    os.makedirs(backup, exist_ok=True)

    for name in names:
        print(f"[{name}] 生成中…")
        raw = os.path.join(RAW, f"{name}-raw.png")
        if not args.from_raw:
            best = (-1.0, "")
            for attempt in range(max(1, args.tries)):
                try:
                    cand = generate(name, key)
                except Exception as exc:  # noqa: BLE001
                    print(f"  重试 {attempt + 1}: {str(exc)[:100]}")
                    time.sleep(4 * (attempt + 1))
                    continue
                score = green_score(Image.open(cand))
                print(f"  第 {attempt + 1} 张：边框绿占比 {score:.2f}")
                if score > best[0]:
                    keep = os.path.join(RAW, f"{name}-raw.png")
                    shutil.copy2(cand, keep)
                    best = (score, keep)
                if score >= args.min_green:
                    break
            if best[0] < 0:
                print(f"  跳过（生成失败）: {name}")
                continue
            raw = best[1]
            if best[0] < args.min_green:
                print(f"  ⚠ 绿幕仍不达标（{best[0]:.2f} < {args.min_green}），用最好的一张，抠底后人工复核")
        if not os.path.exists(raw):
            print(f"  跳过（缺少 raw）: {name}")
            continue
        if not args.no_clean:
            try:
                clean_watermark(raw)
            except Exception as exc:  # noqa: BLE001
                print(f"  [水印] 清理失败，继续：{str(exc)[:80]}")
        im = Image.open(raw)
        cut, cleared = cut_background(im)
        if args.white_glow:
            cut, glow = strip_white_bg(cut)
            cut, faded = fade_neutral_white(cut)
            cleared += glow
            print(f"  [白底] 边缘 flood {glow}px、主体内镂空 {faded}px")
        cut, inner = remove_enclosed_green(cut)
        if args.degreen:
            cut, degreened = neutralize_green(cut)
        else:
            degreened = 0
        cov = coverage(cut)
        if cov < args.min_cov:
            print(f"  ✗ 抠完覆盖率 {cov:.2f} < {args.min_cov}，疑似把主体抠没，**不写回**（raw 留在 {raw}）")
            continue
        sprite = to_sprite(cleanup_residual(cut), canvas_side, body_h)
        # 备份现值
        for frame in FRAMES:
            src = sprite_file(name, frame)
            if os.path.exists(src):
                shutil.copy2(src, os.path.join(backup, os.path.basename(src)))
        # 预览图，便于人眼验收
        preview = Image.new("RGBA", sprite.size, (28, 30, 28, 255))
        preview.alpha_composite(sprite)
        preview_path = os.path.join(ROOT, "tmp", f"preview-{'boss-' if boss else ''}{name}.png")
        preview.convert("RGB").resize((320, 320), Image.LANCZOS).save(preview_path)
        if args.dry_run:
            print(f"  [dry-run] 抠底 {cleared}px，预览 {preview_path}")
            continue
        for frame in FRAMES:
            sprite.save(sprite_file(name, frame), "WEBP", quality=92, method=6)
        print(
            f"  完成：抠底 {cleared}px，封闭绿块 {inner}px，去绿 {degreened}px，覆盖率 {cov:.2f}；"
            f"四帧已写回（{os.path.getsize(sprite_file(name, 'idle')) / 1024:.1f}KB/帧）"
        )
        time.sleep(1.5)

    print(f"[regen] 结束，旧图备份 {backup}")


if __name__ == "__main__":
    main()
