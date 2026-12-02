// 0.10.30：首图种子负例门禁。
// 正向断言只能证明「当前种子是对的」，不能证明「改坏种子会拦住」；
// 这里复制一份种子并分别改坏地图、规则、顺序，要求 check-maps-seed.mjs 必须 exit 1。
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const CHECKER = join(ROOT, "tools/check-maps-seed.mjs");
const SEED = join(ROOT, "game/src/maps-seed.js");
const base = readFileSync(SEED, "utf8");

// 三类篡改分别覆盖对象、规则、顺序三条主断言；每条都必须以非 0 退出。
const cases = [
  ["地图对象被改", 'name: "灰烬村外"', 'name: "灰烬村外·篡改"'],
  ["规则被改", "kills: 8", "kills: 7"],
  ["顺序被改", 'export const SEED_ORDER = ["ash_outskirts"];', "export const SEED_ORDER = [];"]
];

for (const [name, from, to] of cases) {
  test(`maps-seed 负例：${name} 必须 exit 1`, () => {
    assert.ok(base.includes(from), `基准种子缺少可篡改片段：${from}`);
    const dir = mkdtempSync(join(tmpdir(), "oneknife-seed-"));
    const file = join(dir, "maps-seed.js");
    try {
      writeFileSync(file, base.replace(from, to), "utf8");
      const result = spawnSync(process.execPath, [CHECKER, "--seed-path", file], { encoding: "utf8" });
      assert.notEqual(result.status, 0, `篡改「${name}」后校验仍然通过`);
      assert.match(result.stderr, /\[maps-seed-check\] FAIL/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
}
