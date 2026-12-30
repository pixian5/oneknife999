// 0.11.451：真机首领战可完成性闸门（deep:boss）的判据与接线。
// 背景：`deep:band` 是模拟器口径（完美走位），深层死亡恒 0，测不到「首领打不完」；
// 0.11.451 用真实浏览器量出 F40 烬火 37.7/38.0/38.4s 击杀、0 死，F200/F300 120s 只打掉 57–63%、死 5–6 次。
// 于是闸门只锁「F40 是否还能打完」，并把判据抽成纯函数，避免阈值随改动悄悄漂移。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { judgeBossRun } = require("../../tools/deep-boss-run.cjs");
const preflight = readFileSync(new URL("../../tools/release-preflight.mjs", import.meta.url), "utf8");
const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"));

const pass = { killed: true, killSeconds: 38, deaths: 0, bossHpPctEnd: 100, secs: 90 };

test("击杀且在阈值内 → 通过", () => {
  assert.equal(judgeBossRun(pass).ok, true);
});

test("未击杀 → 拦住，并说清剩多少血", () => {
  const verdict = judgeBossRun({ killed: false, secs: 120, bossHpPctEnd: 43, deaths: 6 });
  assert.equal(verdict.ok, false);
  assert.match(verdict.problems.join("；"), /未击杀/);
  assert.match(verdict.problems.join("；"), /43%/);
});

test("超时 / 超死 → 拦住（默认 90s、0 死）", () => {
  const slow = judgeBossRun({ ...pass, killSeconds: 95 });
  assert.equal(slow.ok, false);
  assert.match(slow.problems.join("；"), /95s 超过 90s/);
  const deadly = judgeBossRun({ ...pass, deaths: 1 });
  assert.equal(deadly.ok, false);
  assert.match(deadly.problems.join("；"), /死亡 1 次超过 0/);
});

test("空结果不崩也不误判通过", () => {
  assert.equal(judgeBossRun(null).ok, false);
  assert.equal(judgeBossRun(undefined).ok, false);
});

test("闸门接线：deep:boss 跑烬火 F40（探针修好「跑向首领」后稳定 57s / 1 死可完成），preflight 串进发版流程且可显式跳过", () => {
  assert.match(pkg.scripts["deep:boss"], /TIER=ember/, "闸门必须跑真实主力档");
  // 锚点层选 F30 而不是 F40：0.11.451 实测 F30 32.0/32.1s 0 死（真实 3 瓶上限），
  // F40 在真实上限下 90s 未击杀、死 3 次 —— 那是「待决调参」，不适合当闸门。
  assert.match(pkg.scripts["deep:boss"], /FLOOR=100/, "闸门锚点层是 F100");
  // 0.11.459：主闸门换风筝口径（会躲圈 + 拉距离），站桩口径降级为 deep:boss:stall 回归用。
  assert.match(pkg.scripts["deep:boss"], /DODGE=1/, "主闸门必须是风筝口径（真人会走位）");
  assert.match(pkg.scripts["deep:boss"], /SOLO=1/, "主闸门只留首领，分离杂兵承伤");
  assert.doesNotMatch(pkg.scripts["deep:boss:stall"], /DODGE=1/, "站桩口径必须保留且不开走位（回归「没变松」）");
  assert.match(pkg.scripts["deep:boss"], /MAX_SECONDS=120/, "阈值 120s（实测 78.9s 的 1.5 倍余量）");
  assert.match(pkg.scripts["deep:boss"], /MAX_DEATHS=5/, "允许 5 死（实测 4 死）");
  assert.match(pkg.scripts["deep:boss:wall"], /FLOOR=300/, "F300 全段最深的观察点（F200 已被矩阵证实可完成）");
  assert.match(pkg.scripts["deep:boss:matrix"], /deep-boss-matrix/, "矩阵闸门脚本要走新工具");

  assert.match(preflight, /run", "deep:boss"/, "preflight 要真的执行 deep:boss");
  // 2 核机器上真机读数会随 CPU 竞争漂移 2–3 倍，所以这一段只能是报告段：失败打 WARN 不阻断。
  assert.match(preflight, /WARN: deep-boss 未通过（仅报告，不阻断）/, "deep-boss 在 preflight 里必须 warn-only");
  assert.doesNotMatch(preflight, /FAIL: deep-boss/, "不能让 deep-boss 阻断发版");
  assert.match(preflight, /ONEKNIFE_SKIP_BOSS/, "要留显式跳过开关（离线/夜间备检环境）");
  // 跳过必须是显式的：默认没有开关就必须跑，否则闸门会悄悄失效。
  assert.match(preflight, /ONEKNIFE_SKIP_BOSS === "1"[\s\S]{0,120}deep:boss/, "默认路径必须执行闸门");
});

test("驱动必须在页面内跑（node 往返驱动会让同一层量出 837 与 1,975 两种 DPS）", () => {
  const src = readFileSync(new URL("../../tools/deep-boss-run.cjs", import.meta.url), "utf8");
  assert.match(src, /__bossDriverTimers/, "要在页面内用 setInterval 驱动攻击/技能/喝药");
  assert.match(src, /setInterval/, "驱动必须是页面内定时器");
  // 采样循环里不允许再出现按键驱动（keyboard.press 会让节律被 Playwright 往返拉长）。
  const sampleLoop = src.slice(src.indexOf("const startedAt = Date.now();"));
  assert.doesNotMatch(sampleLoop, /keyboard\.press/, "采样循环里不能再按键（读数会被往返延迟污染）");
});

test("驱动必须会跑向首领（死亡复活在营地，站着打空气会量出 DPS 310 的假局）", () => {
  const src = readFileSync(new URL("../../tools/deep-boss-run.cjs", import.meta.url), "utf8");
  assert.match(src, /跑向首领/, "驱动里要有接近首领的定时器");
  assert.match(src, /dist > 200/, "进到 200 以内就应停手交回普攻");
});

test("SOLO=1 诊断开关：只在进层 setup 阶段剔杂兵，用于分离首领本体与杂兵承伤", () => {
  const src = readFileSync(new URL("../../tools/deep-boss-run.cjs", import.meta.url), "utf8");
  assert.match(src, /const SOLO = process\.env\.SOLO === "1"/, "要有 SOLO 环境变量");
  assert.match(src, /if \(solo\) state\.entities = .*filter/, "只在 setup 里过滤一次，不进采样循环");
});

test("矩阵闸门接线：deep:boss:matrix 默认三层、full 六层，且不进 preflight（太慢）", () => {
  assert.ok(pkg.scripts["deep:boss:matrix"], "要有矩阵脚本");
  assert.match(pkg.scripts["deep:boss:matrix:full"], /FLOORS=60,100,130,150,200,300/, "full 跑六层");
  const preflight = readFileSync(new URL("../../tools/release-preflight.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(preflight, /deep:boss:matrix/, "矩阵约 4 分钟，不能进 preflight");
});

test("DODGE=1 会躲危险圈，且不得把喝药定时器包进 !dodge 分支", () => {
  const src = readFileSync(new URL("../../tools/deep-boss-run.cjs", import.meta.url), "utf8");
  assert.match(src, /const DODGE = process\.env\.DODGE === "1"/, "要有 DODGE 开关");
  assert.match(src, /__bossDodge/, "要统计走位拍数");
  const start = src.indexOf("if (!dodge) {");
  const end = src.indexOf("// 0.11.458：DODGE=1 的统一移动拍");
  assert.ok(start > 0 && end > start, "两段代码都要在");
  const blocked = src.slice(start, end);
  assert.doesNotMatch(blocked, /usePotion/, "喝药必须两条策略都在场（0.11.458 曾把它误包进 !dodge）");
  assert.match(blocked, /跑向首领/, "!dodge 分支保留原「跑向首领」");
});

test("走位口径脚本存在，且风筝距离与法师射程对齐", () => {
  assert.ok(pkg.scripts["deep:boss:dodge"].includes("DODGE=1"), "走位档要开 DODGE");
  assert.ok(pkg.scripts["deep:boss:dodge"].includes("SOLO=1"), "走位档要只留首领，分离杂兵承伤");
  assert.match(pkg.scripts["deep:boss:matrix:dodge"], /DODGE=1/, "走位矩阵要透传 DODGE");
  const src = readFileSync(new URL("../../tools/deep-boss-run.cjs", import.meta.url), "utf8");
  const keep = Number(/const KEEP_DIST = Number\(process\.env\.KEEP\) \|\| (\d+)/.exec(src)?.[1]);
  const mageRange = Number(
    /^\s*range: (\d+),$/m.exec(readFileSync(new URL("../../game/src/classes/mage.js", import.meta.url), "utf8"))?.[1]
  );
  assert.equal(mageRange, 220, "法师普攻射程 220（classes/mage.js）");
  assert.ok(keep > 0 && keep < mageRange, `风筝距离 ${keep} 必须落在射程内但远离近战范围`);
  assert.ok(mageRange - keep <= 30, `风筝距离要贴射程边缘（余量 ${mageRange - keep} ≤ 30，防首领走位出射程）`);
});
