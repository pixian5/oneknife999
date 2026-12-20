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
// 0.11.124：字符集补 `*`，否则 `npm run test:ui:*` 会被截成 `test:ui:`（尾冒号），通配分支永远走不到。
const pattern = /npm run ([a-zA-Z0-9:_*-]+)/g;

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

// 0.11.124：文档里偶尔要写通配（`npm run test:ui:*` 表示「test:ui 开头的这套脚本」）。
// 旧版把整串当脚本名查，`package.json` 里当然没有，直接把单测判红——写文档的人只能绕开，
// 反而更不容易表达清楚。现在按通配前的前缀校验：至少要有一个真实脚本以该前缀开头。
function isKnownReference(name) {
  if (scripts.has(name)) return true;
  const star = name.indexOf("*");
  if (star < 0) return false;
  const prefix = name.slice(0, star);
  if (!prefix) return true; // 整个 `*` 表示「任意脚本」，不做约束
  for (const script of scripts) {
    if (script.startsWith(prefix)) return true;
  }
  return false;
}

function missingReferences() {
  const missing = new Map();
  for (const file of markdownFiles()) {
    const rel = relative(ROOT, file).split("\\").join("/");
    if (EXEMPT_FILES.has(rel)) continue;
    const source = readFileSync(file, "utf8");
    for (const match of source.matchAll(pattern)) {
      const name = match[1];
      if (isKnownReference(name)) continue;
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

test("通配写法按前缀校验，不是整串比对（0.11.124）", () => {
  // 真实存在的前缀：应通过
  assert.equal(isKnownReference("test:ui:*"), true, "test:ui:* 应命中 test:ui:touch 等真实脚本");
  assert.equal(isKnownReference("test:ui:touch"), true, "普通脚本名不受影响");
  assert.equal(isKnownReference("*"), true, "裸 * 表示不约束");
  // 不存在的前缀：仍必须判红，避免把守卫放空
  assert.equal(isKnownReference("no-such-prefix:*"), false);
  // 中间通配也走前缀口径，不能因为前半段存在就放过
  assert.equal(isKnownReference("test:*:abyss"), true, "前缀 test: 存在即视为已知");
  assert.equal(isKnownReference(":bad*"), false, "前缀为空串外的非法前缀应判红");
});
