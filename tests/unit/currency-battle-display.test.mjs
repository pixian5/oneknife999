// 0.11.521：补齐首屏最后两处裸货币文案（强化成功确认 + 主流程日志），
// 并把任务链渲染迁入懒包 render-hud-panels.js，为首屏预算腾出余量。
// 缺陷原型：强化确认写「消耗 30653 金币」、击杀/拾取/继承日志写「获得 12345 金币」，
// 同屏 HUD 与商店却走千分位「30,653」；同一笔金币在日志里没有分隔符。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { fmtCount } from "../../game/src/util.js";

const read = (rel) => readFileSync(fileURLToPath(new URL(`../../${rel}`, import.meta.url)), "utf8");
const INPUT = read("game/src/input.js");
const MAIN = read("game/src/main.js");
const HUD = read("game/src/render-hud.js");
const PANELS = read("game/src/render-hud-panels.js");

test("input.js：两段式强化确认的报价走 fmtCount", () => {
  assert.ok(INPUT.includes('import { $, distance, fmtCount } from "./util.js"'), "input.js 必须导入 fmtCount");
  assert.ok(INPUT.includes("消耗 ${fmtCount(quote.cost)} 金币"), "强化确认报价必须走 fmtCount");
  assert.equal(/消耗 \$\{quote\.cost\} 金币/.test(INPUT), false, "仍存在裸报价插值");
});

test("main.js：击杀/连击/灰烬/宝箱/拾取/继承的货币数字全部走 fmtCount", () => {
  assert.match(MAIN, /import \{ \$, clamp, distance, rand, fmtCount \} from "\.\/util\.js"/);
  for (const expected of [
    "额外 ${fmtCount(bonusGold)} 金币",
    "获得 ${fmtCount(expGain)} 经验与 ${fmtCount(goldGain)} 金币",
    "金币 +${fmtCount(clearExtra.gold)}，装备",
    "金币 +${fmtCount(gold)}、首领印记",
    "获得 ${fmtCount(pickup.log.amount)} 金币",
    "（工费 ${fmtCount(fee)}）",
    "需 ${fmtCount(fee)}（缺 ${fmtCount(fee - (state.player.gold || 0))}）"
  ]) {
    assert.ok(MAIN.includes(expected), `main.js 缺少格式化文案：${expected}`);
  }
  for (const raw of [
    /额外 \$\{bonusGold\} 金币/,
    /获得 \$\{expGain\} 经验与 \$\{goldGain\} 金币/,
    /金币 \+\$\{clearExtra\.gold\}，装备/,
    /金币 \+\$\{gold\}、首领印记/,
    /获得 \$\{pickup\.log\.amount\} 金币/,
    /（工费 \$\{fee\}）/,
    /需 \$\{fee\}（缺 \$\{fee - \(state\.player\.gold \|\| 0\)\}）/
  ]) {
    assert.equal(raw.test(MAIN), false, `main.js 仍有裸货币插值：${raw}`);
  }
});

test("任务链渲染已下沉到懒包 render-hud-panels.js，首屏通过 requestPanel 触发", () => {
  assert.equal(/function renderQuestChain\s*\(/.test(HUD), false, "render-hud.js 不应再包含任务链渲染实现");
  assert.ok(HUD.includes('requestPanel("renderQuestChain")'), "renderHud 必须通过 requestPanel 懒加载任务链");
  assert.ok(PANELS.includes("export function renderQuestChain()"), "懒包必须导出 renderQuestChain");
  for (const token of [
    "objectiveView",
    "questStatus",
    "chapterStats",
    "campaignGrowth",
    "QUEST_REWARD"
  ]) {
    assert.ok(PANELS.includes(token), `懒包任务链缺少依赖：${token}`);
  }
});

test("fmtCount 千分位行为覆盖本轮所有金额形态", () => {
  assert.equal(fmtCount(12345), "12,345");
  assert.equal(fmtCount(30653), "30,653");
  assert.equal(fmtCount(0), "0");
  assert.equal(fmtCount(-5), "0");
});
