#!/usr/bin/env python3
"""把素材引用从 .png/.jpg 改到 .webp（0.10.23）。

规则：
1. 字面量：`xxx.png` / `xxx.jpg`，若 assets 下存在 `xxx.webp`，就替换；
2. 模板字符串：`` `${base}.png` `` 这类以 `}.png` / `}.jpg` 结尾的，统一换成 `}.webp`；
3. 覆盖 game/index.html、game/game.css、game/src/*.js、tests/**、tools/asset-audit.mjs、tools/asset-budget.mjs。

跑完必须用浏览器做一次 404 巡检，不能只看替换了多少行。
"""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "game" / "assets"

TARGETS = [
    ROOT / "game" / "index.html",
    ROOT / "game" / "game.css",
    *sorted((ROOT / "game" / "src").glob("*.js")),
    *sorted((ROOT / "tests").rglob("*.mjs")),
    *sorted((ROOT / "tests").rglob("*.cjs")),
    ROOT / "tools" / "asset-audit.mjs",
    ROOT / "tools" / "asset-budget.mjs",
]

LITERAL = re.compile(r"([A-Za-z0-9_\-\u4e00-\u9fa5]+)\.(png|jpg|jpeg)")
TEMPLATE = re.compile(r"\}\.(png|jpg|jpeg)")


def main():
    have = {p.stem for p in ASSETS.glob("*.webp")}
    total = 0
    for path in TARGETS:
        if not path.exists():
            continue
        src = path.read_text(encoding="utf-8")
        out = src

        def lit(m):
            if m.group(1) in have:
                return f"{m.group(1)}.webp"
            return m.group(0)

        out = LITERAL.sub(lit, out)
        if path.suffix == ".js" or path.suffix == ".mjs" or path.suffix == ".cjs":
            out = TEMPLATE.sub("}.webp", out)
        if out != src:
            path.write_text(out, encoding="utf-8")
            changed = sum(1 for a, b in zip(src.splitlines(), out.splitlines()) if a != b)
            total += changed
            print(f"[refs] {path.relative_to(ROOT)}：{changed} 行")
    print(f"[refs] 合计 {total} 行")


if __name__ == "__main__":
    main()
