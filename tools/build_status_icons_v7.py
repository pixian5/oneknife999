#!/usr/bin/env python3
# 第七批状态图标透明化：CogView 黑底方图 → 自动取非黑包围盒 → 128px 圆形 alpha → WebP。
# 与 tools/build_status_icons.py 同一套工艺（纯 PIL 圆形蒙版，不引入 rembg/u2net）；
# 区别是本批两张图的黑底边界不固定，裁切框按非黑像素自动计算，避免手写坐标随补拍失效。
from pathlib import Path

from PIL import Image, ImageDraw, ImageEnhance, ImageFont

ROOT = Path(__file__).resolve().parent.parent
ART = ROOT / "美术素材-CogView" / "第七批-灼烧与麻痹状态图标"
OUT = ROOT / "game" / "assets"
FONT = "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc"

# slug、源文件、提亮、对比度；01 选 d（中央火柱），02 选 a（电弧锁链）
ITEMS = [
    ("status-burn", "01d-状态-灼烧.jpg", 1.20, 1.10),
    ("status-paralysis", "02a-状态-麻痹.jpg", 1.42, 1.14),
]


def content_box(image: Image.Image, threshold: int = 18, pad_ratio: float = 0.02):
    """按非黑像素求包围盒，再补成正方形；黑底图没有 alpha，只能靠亮度判断。"""
    gray = image.convert("L")
    mask = gray.point(lambda value: 255 if value > threshold else 0)
    box = mask.getbbox()
    if not box:
        raise RuntimeError("整张图都是黑的，无法裁切")
    left, top, right, bottom = box
    side = max(right - left, bottom - top)
    pad = int(side * pad_ratio)
    side += pad * 2
    cx, cy = (left + right) // 2, (top + bottom) // 2
    left, top = cx - side // 2, cy - side // 2
    return (max(0, left), max(0, top), min(image.width, left + side), min(image.height, top + side))


def circular_alpha(size: int, feather: int = 3) -> Image.Image:
    """4× 超采样圆形蒙版，缩到目标尺寸后边缘无锯齿。"""
    big = size * 4
    mask = Image.new("L", (big, big), 0)
    draw = ImageDraw.Draw(mask)
    draw.ellipse((feather * 4, feather * 4, big - feather * 4, big - feather * 4), fill=255)
    return mask.resize((size, size), Image.LANCZOS)


def font(size: int):
    try:
        return ImageFont.truetype(FONT, size)
    except OSError:
        return ImageFont.load_default()


def build_icon(slug: str, filename: str, brightness: float, contrast: float) -> Path:
    source = Image.open(ART / filename).convert("RGB")
    box = content_box(source)
    image = source.crop(box).resize((128, 128), Image.LANCZOS)
    image = ImageEnhance.Brightness(image).enhance(brightness)
    image = ImageEnhance.Contrast(image).enhance(contrast)
    image = image.convert("RGBA")
    image.putalpha(circular_alpha(128, feather=3))
    target = OUT / f"{slug}.webp"
    # 无损 WebP：图标只有 128px，体积可控，且不引入压缩噪点。
    image.save(target, "WEBP", lossless=True, method=6)
    return target


def checkerboard(size: int, cell: int = 8, dark=(30, 32, 36), light=(52, 56, 62)) -> Image.Image:
    sheet = Image.new("RGB", (size, size), dark)
    draw = ImageDraw.Draw(sheet)
    for y in range(0, size, cell):
        for x in range(0, size, cell):
            if (x // cell + y // cell) % 2 == 0:
                draw.rectangle((x, y, x + cell - 1, y + cell - 1), fill=light)
    return sheet


def build_preview(paths):
    """透明底 64/32px 预览 + 与既有 5 枚状态图标并排，确认新图标不撞脸。"""
    previews = ["status-poison", "status-slow", "status-stun", "status-blind", "status-armor-break"]
    existing = [OUT / f"{slug}.webp" for slug in previews]
    all_paths = existing + paths
    labels = [p.replace("status-", "") for p in previews + [Path(p).stem.replace("status-", "") for p in paths]]
    cell_w, cell_h, pad = 180, 190, 20
    cols = len(all_paths)
    sheet = Image.new("RGB", (cell_w * cols + pad * 2, cell_h * 2 + pad * 3), (12, 14, 18))
    draw = ImageDraw.Draw(sheet)
    for row, size in enumerate((64, 32)):
        y = pad + row * (cell_h + pad)
        draw.text((pad, y - 2), f"{size}px", font=font(18), fill=(205, 169, 100))
        for col, path in enumerate(all_paths):
            x = pad + col * cell_w
            bg = checkerboard(size)
            icon = Image.open(path).convert("RGBA").resize((size, size), Image.LANCZOS)
            bg.paste(icon, (0, 0), icon)
            sheet.paste(bg, (x, y + 24))
            draw.text((x, y + 24 + size + 8), labels[col], font=font(16), fill=(230, 232, 236))
    out = ART / "透明底预览.jpg"
    sheet.save(out, quality=94, optimize=True)
    print("透明底预览", out, sheet.size)


if __name__ == "__main__":
    built = []
    for slug, filename, brightness, contrast in ITEMS:
        path = build_icon(slug, filename, brightness, contrast)
        built.append(path)
        image = Image.open(path)
        print(slug, path, image.size, image.mode, f"{path.stat().st_size / 1024:.1f}KB")
    build_preview(built)
