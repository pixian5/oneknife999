#!/usr/bin/env python3
# 第八批深层四带场景：CogView 1344×768 → 16:9 裁切 → 1600×900 → 压暗降饱和 → WebP。
# 背景要垫在战斗画面后面，亮度和饱和度必须比概念稿低一档，否则怪物/飘字读不清。
from pathlib import Path

from PIL import Image, ImageEnhance, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
ART = ROOT / "美术素材-CogView" / "第八批-深层四带场景"
OUT = ROOT / "game" / "assets"
FONT = "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc"

TARGET = (1600, 900)

# 输出名、源文件、亮度、对比度、饱和度；从 abyss-bg-03 起编号（旧 abyss-bg-01/02 调色图已于 0.11.115 清理）。
ITEMS = [
    ("abyss-bg-03", "01-幽紫地宫.jpg", 0.92, 1.02, 0.95, None),
    ("abyss-bg-04", "02-青铜祭坛.jpg", 0.76, 1.03, 0.78, None),
    # 血月 v2：月亮压在天空上部，地图纵向滚动时抬头就能看到，不占战斗区
    ("abyss-bg-05", "03b-血月荒原-v2.jpg", 0.80, 1.03, 0.68, None),
    ("abyss-bg-06", "04b-虚空神殿-v2.jpg", 0.95, 1.03, 0.74, None),
]


def font(size: int):
    try:
        return ImageFont.truetype(FONT, size)
    except OSError:
        return ImageFont.load_default()


def to_target_ratio(image: Image.Image, crop_top=None) -> Image.Image:
    """裁到 16:9 再放大到 1600×900。crop_top 是构图重心控制：
    游戏画布是 2.4:1 的超宽条，居中裁会把画面上下各切掉约 1/3，
    所以关键元素（血月的月亮）必须提前落在「画布可见中上带」，不能交给运行时居中裁。"""
    width, height = image.size
    want_h = round(width * 9 / 16)
    if want_h <= height:
        top = (height - want_h) // 2 if crop_top is None else max(0, min(height - want_h, crop_top))
        image = image.crop((0, top, width, top + want_h))
    return image.resize(TARGET, Image.LANCZOS)


def build_one(slug: str, filename: str, brightness: float, contrast: float, saturation: float, crop_top=None):
    image = Image.open(ART / filename).convert("RGB")
    image = to_target_ratio(image, crop_top)
    image = ImageEnhance.Brightness(image).enhance(brightness)
    image = ImageEnhance.Contrast(image).enhance(contrast)
    image = ImageEnhance.Color(image).enhance(saturation)
    target = OUT / f"{slug}.webp"
    image.save(target, "WEBP", quality=78, method=6)
    return target


def build_preview(paths):
    """四张 640×360 横排，确认四带色相差异明显、且都不抢战斗画面。"""
    thumb = (640, 360)
    pad = 16
    sheet = Image.new("RGB", (thumb[0] * 2 + pad * 3, thumb[1] * 2 + pad * 3), (12, 14, 18))
    draw = ImageDraw.Draw(sheet)
    labels = ["F1-80 幽紫地宫", "F81-160 青铜祭坛", "F161-240 血月荒原", "F241-330 虚空神殿"]
    for index, path in enumerate(paths):
        image = Image.open(path).convert("RGB").resize(thumb, Image.LANCZOS)
        x = pad + (index % 2) * (thumb[0] + pad)
        y = pad + (index // 2) * (thumb[1] + pad)
        sheet.paste(image, (x, y))
        draw.text((x + 8, y + 8), labels[index], font=font(20), fill=(240, 226, 196))
    out = ART / "四带缩略图.jpg"
    sheet.save(out, quality=92, optimize=True)
    print("四带缩略图", out, sheet.size)


if __name__ == "__main__":
    built = []
    for slug, filename, brightness, contrast, saturation, crop_top in ITEMS:
        path = build_one(slug, filename, brightness, contrast, saturation, crop_top)
        built.append(path)
        image = Image.open(path)
        print(slug, path, image.size, f"{path.stat().st_size / 1024:.0f}KB")
    build_preview(built)
