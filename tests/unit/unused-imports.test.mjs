// 0.11.72：无用导入守卫。
// 背景：render-hud.js 曾同时挂着 15 个从未使用的导入（monsterProfile 甚至把怪物档案模块
// 拉进首屏预取图），main.js 也有 5 个；Rollup 会把它们 tree-shake 掉，所以既不报错也不影响字节，
// 但会让「谁依赖谁」失真——排查首屏体积时极易误判。
// 规则：game/src 下每个 import 说明符（含多行写法）都必须在文件正文里再出现一次；`$` 这类
// 极短名字跳过按词匹配（正则词边界会把 `$("x")` 也算成单独出现，容易误报）。
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const SRC = path.join(ROOT, "game", "src");
const SKIP_NAMES = new Set(["$"]);

function importSpecifiers(code) {
  const specs = [];
  const re = /import\s+(?:[\w$]+\s*,\s*)?\{([^}]*)\}\s+from\s+["'][^"']+["']/g;
  let match;
  while ((match = re.exec(code))) {
    for (const part of match[1].split(",")) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      // `x as y` 只检查本地名 y。
      specs.push(
        trimmed
          .split(/\s+as\s+/)
          .pop()
          .trim()
      );
    }
  }
  return specs;
}

test("game/src 没有从未使用的命名导入", () => {
  const problems = [];
  for (const file of readdirSync(SRC).filter((name) => name.endsWith(".js"))) {
    const code = readFileSync(path.join(SRC, file), "utf8");
    for (const name of importSpecifiers(code)) {
      if (SKIP_NAMES.has(name)) continue;
      const used = (code.match(new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "g")) || []).length;
      if (used <= 1) problems.push(`${file}: ${name}`);
    }
  }
  assert.equal(problems.length, 0, `发现 ${problems.length} 处无用导入：\n${problems.join("\n")}`);
});
