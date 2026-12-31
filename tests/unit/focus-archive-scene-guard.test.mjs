// 0.11.507：归档覆盖保护 + 场景集缺口不算通过的契约。
// 缺陷原型（实测过）：用 `--scene=hud,pause --dump=…` 跑探针，会把同版本同视口的归档
// 覆盖成只含 2 个场景的小清单；下一版拿完整 6 个场景去 diff 时，缺的 4 个场景只印一句
// 「A 里没有这个场景」就 continue，汇总仍是「新增 0 / 消失 0」、退出码 0 —— 假绿。
// 两道防线：写侧「更少的场景集不得覆盖更全的旧档」，比侧「场景集不一致直接判不通过」。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { shouldReplaceArchive } = require("../../tools/focus-audit.cjs");
const read = (rel) => readFileSync(fileURLToPath(new URL(`../../${rel}`, import.meta.url)), "utf8");

test("场景集是超集或相等才允许覆盖，子集一律拒绝", () => {
  assert.equal(shouldReplaceArchive(["hud", "pause"], ["hud", "pause", "shop"]), true, "更多场景 → 允许覆盖");
  assert.equal(shouldReplaceArchive(["hud", "pause"], ["hud", "pause"]), true, "相同场景 → 允许覆盖");
  assert.equal(shouldReplaceArchive(["hud", "pause", "shop"], ["hud", "pause"]), false, "更少场景 → 拒绝覆盖");
  assert.equal(shouldReplaceArchive([], ["hud"]), true, "旧档没有场景信息 → 允许覆盖");
  assert.equal(shouldReplaceArchive(["hud", "pause"], []), false, "新清单空场景 → 拒绝覆盖");
  assert.equal(shouldReplaceArchive(["hud", "pause"], ["hud", "shop"]), false, "场景不同（互不包含）→ 拒绝覆盖");
});

test("脏输入不抛错", () => {
  assert.equal(shouldReplaceArchive(undefined, ["hud"]), true);
  assert.equal(shouldReplaceArchive(["hud"], null), false);
  assert.equal(shouldReplaceArchive("not-array", ["hud"]), true);
});

test("归档步骤真的用了 shouldReplaceArchive，且拒绝时打印保留旧档", () => {
  const src = read("tools/focus-audit.cjs");
  assert.match(src, /if \(!shouldReplaceArchive\(oldScenes, newScenes\)\)/);
  assert.match(src, /ARCHIVE 跳过写入/);
  assert.match(src, /ARCHIVE 保留旧档/);
  assert.match(src, /本次场景更少，未覆盖/);
});

test("diff 在场景集不一致时判不通过（退出码 1 且有说明）", () => {
  const src = read("tools/focus-dump-diff.mjs");
  assert.match(src, /const incomparable = sceneOnlyA\.length > 0 \|\| sceneOnlyB\.length > 0;/);
  assert.match(src, /场景集不一致/);
  assert.match(src, /removed > 0 \|\| missedDelta > 0 \|\| incomparable \? 1 : 0/);
  assert.match(src, /pair\.stale/);
  assert.match(src, /本次门禁的归档没有落盘/);
});

// 0.11.509：--dump 默认不写门禁归档（只有显式 --archive 才写，--no-archive 优先）。
// 0.11.508 现场：手工探针 `--dump=…` 走了自动归档，换了套场景集就把 320×480 的门禁基线口径从 6 场景改成 14 场景，
// 换口径还得把上一版基线也重跑一遍。现在 dump 只是日志，门禁基线只有发布门禁能写。
test("0.11.509 归档开关：--dump 默认不归档，--archive 才写且 --no-archive 优先", () => {
  const src = read("tools/focus-audit.cjs");
  assert.match(src, /const ARCHIVE_FLAG = process\.argv\.includes\("--archive"\)/);
  assert.match(src, /const NO_ARCHIVE = process\.argv\.includes\("--no-archive"\)/);
  assert.match(src, /const WRITE_ARCHIVE = Boolean\(DUMP_PATH\) && ARCHIVE_FLAG && !NO_ARCHIVE/);
  assert.match(src, /if \(!WRITE_ARCHIVE\) \{/);
  assert.match(src, /\} else \{/);
  assert.match(src, /ARCHIVE 跳过：--dump 默认不写门禁归档/);
});

test("0.11.509 调用点：发布门禁与 qa:order:dump 必须带 --archive，其它入口不能偷偷归档", () => {
  const release = read("tools/focus-dump-release.sh");
  assert.match(release, /focus-audit\.cjs --order --archive --dump=/);
  const pkg = JSON.parse(read("package.json"));
  assert.match(pkg.scripts["qa:order:dump"], /--archive/);
  // 其它 qa:order* / tab-order 入口都是只读门禁或探针，不许带 --archive
  for (const [name, cmd] of Object.entries(pkg.scripts)) {
    if (name === "qa:order:dump") continue;
    if (!/focus-audit\.cjs/.test(cmd)) continue;
    assert.equal(/--archive/.test(cmd), false, `${name} 不该带 --archive`);
  }
});
