// 0.11.82：文档里写的 `npm run X` 必须真的存在。
//
// 起因：0.11.75/0.11.76 新增 `tools/soak-probe.mjs` 时，README、CHANGELOG、docs、经验里
// 一律写成 `npm run check:soak` / `npm run check:soak:abyss`，但 **package.json 里从没注册过这两个脚本**
// （`git log -S"check:soak" -- package.json` 为空）。任何人照着文档执行都会吃到
// `npm error Missing script`，而文档本身看起来毫无问题。
//
// 这类脱节只有两个发现途径：有人真去跑，或者有人去扫。本用例负责后者。
// 占位符请写 `npm run <名字>`（尖括号），否则会被当成真实引用扫出来——
// 本用例第一版就被自己文档里的 `npm run X` 判红过一次。
const pattern = /npm run ([a-zA-Z0-9:_-]+)/g;

// 只放「引用了当时就故意没有的脚本」的历史文档，并且必须写清原因。
const EXEMPT_FILES = new Map([
  ["docs/20261023-0205-建设优化方案-DeepSeek-V4.1-Flash.md", "历史方案文档，verify:ci 是当时的设想，未落地也没打算落地"],
  ["docs/20261208-0546-下一步待实现-豆包.md", "待实现清单，test:balance 是「建议增加」而不是既有脚本"],
  ["seed开发方案.md", "另一个项目（seed）的方案文档，不是本仓库的脚本"]
]);

import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const scripts = new Set(Object.keys(JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).scripts || {}));

const SKIP_DIRS = new Set(["node_modules", ".git", ".test-artifacts", "dist", "release", "backup"]);

function markdownFiles(dir = ROOT, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      markdownFiles(join(dir, entry.name), out);
    } else if (entry.name.endsWith(".md")) {
      out.push(join(dir, entry.name));
    }
  }
  return out;
}

function missingReferences() {
  const missing = new Map();
  for (const file of markdownFiles()) {
    const rel = relative(ROOT, file).split("\\").join("/");
    if (EXEMPT_FILES.has(rel)) continue;
    const source = readFileSync(file, "utf8");
    for (const match of source.matchAll(pattern)) {
      const name = match[1];
      if (scripts.has(name)) continue;
      if (!missing.has(name)) missing.set(name, new Set());
      missing.get(name).add(rel);
    }
  }
  return missing;
}

test("文档里引用的 npm 脚本都真实存在", () => {
  const missing = missingReferences();
  const detail = [...missing.entries()].map(([name, files]) => `  ${name} ← ${[...files].join("、")}`).join("\n");
  assert.equal(missing.size, 0, `以下脚本在 package.json 里不存在，照着文档执行会 Missing script：\n${detail}`);
});

test("挂机探针的两个入口都在", () => {
  // 这两个脚本就是本次修复的直接对象，单独钉一条，防止以后被合并/改名时又漏文档。
  assert.ok(scripts.has("check:soak"), "package.json 缺少 check:soak");
  assert.ok(scripts.has("check:soak:abyss"), "package.json 缺少 check:soak:abyss");
});

test("豁免清单里的文件确实还存在", () => {
  const files = new Set(markdownFiles().map((f) => relative(ROOT, f).split("\\").join("/")));
  for (const [rel, reason] of EXEMPT_FILES) {
    assert.ok(files.has(rel), `豁免的 ${rel}（${reason}）已不存在，请从 EXEMPT_FILES 里删掉`);
  }
});
