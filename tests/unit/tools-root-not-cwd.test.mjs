// 0.11.128：工具脚本定位仓库文件不得依赖 process.cwd()。
//
// 0.11.127 修的是 `tests/game-entry.cjs` 的预检（从子目录跑就读不到 VERSION，静默降级）。
// 顺着排查发现 7 个 tools/*.mjs 也用 `process.cwd()` 当仓库根：平时经 npm 脚本调用（cwd = 仓库根）
// 看不出问题，一旦 `cd tools && node check-version.mjs` 或从别的目录调用，就会读错路径或直接崩，
// 而报错信息通常指向「文件不存在」，很难联想到是 cwd。
import assert from "node:assert/strict";
import { test } from "node:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const TOOLS = join(ROOT, "tools");

// 真的有「按调用者工作目录工作」语义的脚本才可进白名单，并写清理由。
const ALLOW_CWD = new Map([]);

function toolFiles() {
  return readdirSync(TOOLS).filter((name) => name.endsWith(".mjs"));
}

test("tools/*.mjs 不使用 process.cwd() 定位仓库文件", () => {
  const hits = [];
  for (const name of toolFiles()) {
    if (ALLOW_CWD.has(name)) continue;
    const source = readFileSync(join(TOOLS, name), "utf8");
    if (source.includes("process.cwd()")) hits.push(name);
  }
  assert.deepEqual(hits, [], `这些工具仍用 process.cwd() 当仓库根（从子目录跑会读错文件），请改用 import.meta.url：${hits.join("、")}`);
});

test("已知需要仓库根的检查脚本都写了 import.meta.url 版本", () => {
  // 这几个是 `npm run check` 的组成部分，必须能在任意 cwd 下跑对。
  for (const name of [
    "check-version.mjs",
    "check-asset-packs.mjs",
    "check-syntax.mjs",
    "check-doc-links.mjs",
    "asset-budget.mjs",
    "release-e2e-cache.mjs",
    "release-preflight-creds.mjs"
  ]) {
    const source = readFileSync(join(TOOLS, name), "utf8");
    assert.ok(source.includes('new URL("..", import.meta.url)'), `${name} 应使用 new URL("..", import.meta.url) 推导仓库根`);
  }
});
