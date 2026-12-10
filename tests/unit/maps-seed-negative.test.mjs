// 0.10.30：首图种子负例门禁。
// 正向断言只能证明「当前种子是对的」，不能证明「改坏种子会拦住」；
// 这里复制一份种子并分别改坏地图、规则、顺序，要求 check-maps-seed.mjs 必须 exit 1。
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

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

// 0.10.31：哈希相同但对象不等的边界。
// 用 Proxy 的 toJSON 让种子整体 JSON 哈希仍等于正确种子，但 ash_outskirts 的 name 已篡改；
// 这样哈希断言会通过，必须由对象深比较单独报错，证明 6 项断言没有互相掩盖。
test("maps-seed 边界：哈希相同但对象不等必须由深比较拦住", () => {
  const seedUrl = pathToFileURL(SEED).href;
  const source = `import { SEED_MAPS as BASE_SEED_MAPS } from ${JSON.stringify(seedUrl)};
export { SEED_ORDER, SEED_RULES } from ${JSON.stringify(seedUrl)};
const tampered = {
  ...BASE_SEED_MAPS,
  ash_outskirts: { ...BASE_SEED_MAPS.ash_outskirts, name: "灰烬村外·哈希碰撞" }
};
export const SEED_MAPS = new Proxy(tampered, {
  get(target, prop) {
    if (prop === "toJSON") return () => BASE_SEED_MAPS;
    return target[prop];
  },
  ownKeys() { return Reflect.ownKeys(BASE_SEED_MAPS); },
  getOwnPropertyDescriptor(target, prop) { return Object.getOwnPropertyDescriptor(BASE_SEED_MAPS, prop); }
});
`;
  const dir = mkdtempSync(join(tmpdir(), "oneknife-seed-collision-"));
  const file = join(dir, "maps-seed.js");
  try {
    writeFileSync(file, source, "utf8");
    const result = spawnSync(process.execPath, [CHECKER, "--seed-path", file], { encoding: "utf8" });
    assert.notEqual(result.status, 0, "哈希相同但对象不等的种子仍然通过");
    assert.match(result.stderr, /SEED_MAPS\["ash_outskirts"\]/);
    assert.doesNotMatch(result.stderr, /种子逐字节哈希不一致/, "哈希断言不应先报错，否则无法证明深比较单独生效");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
