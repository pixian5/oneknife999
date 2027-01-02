// 0.11.518 通关奖励展示契约：
// QUEST_REWARD（config.js）是发放与展示的唯一事实源；展示层（render-hud 三处 + 懒包 clear-announce）
// 必须统一走 0.11.504 起的货币单源 fmtCount，不能再出现裸数字插值；
// 常量同时冻结并设上界，防止后续改数值时绕过评审悄悄通胀或改坏类型。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { QUEST_REWARD } from "../../game/src/config.js";
import { fmtCount } from "../../game/src/util.js";
import { announceMapClear } from "../../game/src/clear-announce.js";

const read = (rel) => readFileSync(fileURLToPath(new URL(`../../${rel}`, import.meta.url)), "utf8");

test("QUEST_REWARD 冻结且有上界：正整数字段，金币 ≤ 100000、印记 ≤ 10000", () => {
  assert.equal(Object.isFrozen(QUEST_REWARD), true, "QUEST_REWARD 必须是冻结常量，防止运行期被改写");
  assert.ok(Number.isInteger(QUEST_REWARD.gold) && QUEST_REWARD.gold > 0 && QUEST_REWARD.gold <= 100000, `金币越界：${QUEST_REWARD.gold}`);
  assert.ok(
    Number.isInteger(QUEST_REWARD.marks) && QUEST_REWARD.marks > 0 && QUEST_REWARD.marks <= 10000,
    `印记越界：${QUEST_REWARD.marks}`
  );
  assert.throws(() => {
    QUEST_REWARD.gold = 999999;
  }, TypeError);
});

test("render-hud 与任务链懒包三处通关奖励文案全部走 fmtCount，不再裸拼 QUEST_REWARD", () => {
  // 0.11.521：任务链渲染下沉到懒包 render-hud-panels.js，其中一处奖励文案随之迁移。
  const hud = read("game/src/render-hud.js");
  const panels = read("game/src/render-hud-panels.js");
  for (const src of [hud, panels]) {
    assert.match(src, /import \{[^}]*fmtCount[^}]*\} from "\.\/util\.js"/);
    assert.match(src, /fmtCount\(QUEST_REWARD\.(gold|marks)\)/);
    // 任何模板字符串里都不允许再直接插 QUEST_REWARD.gold / marks
    assert.equal(/\$\{QUEST_REWARD\.(gold|marks)\}/.test(src), false, "通关奖励文案又拼裸数字了");
  }
  const rewardLines = [hud, panels]
    .flatMap((src) => src.split("\n"))
    .filter((line) => line.includes("通关奖励") && line.includes("金币") && !line.trim().startsWith("//"));
  assert.equal(rewardLines.length >= 3, true, "应保留三处通关奖励文案");
  for (const line of rewardLines) {
    assert.match(line, /QUEST_REWARD_(GOLD|MARKS)_TEXT/, `文案没走预格式化变量：${line.trim()}`);
  }
});

test("clear-announce 懒包日志用 fmtCount 格式化奖励，且 4 位数起显示千分位", () => {
  const src = read("game/src/clear-announce.js");
  assert.match(src, /import \{ fmtCount \} from "\.\/util\.js"/);
  assert.match(src, /\$\{fmtCount\(gold\)\} 金币、\$\{fmtCount\(marks\)\} 印记已发/);
  const logs = [];
  const toasts = [];
  announceMapClear({
    mapName: "测试图",
    reveal: "揭示文本",
    exitText: "东侧出口",
    nextName: "下一关",
    gold: 12345,
    marks: 6789,
    log: (text) => logs.push(text),
    showToast: (text) => toasts.push(text)
  });
  assert.equal(logs.length, 2);
  assert.match(logs[1], new RegExp(`${fmtCount(12345)} 金币、${fmtCount(6789)} 印记已发`));
  assert.match(logs[1], /12,345 金币、6,789 印记已发/);
  assert.equal(toasts.length, 1);
});

test("main 发放奖励只读 QUEST_REWARD，且传给懒包的是同一常量", () => {
  const src = read("game/src/main.js");
  assert.match(src, /state\.player\.gold \+= QUEST_REWARD\.gold;/);
  assert.match(src, /state\.player\.marks \+= QUEST_REWARD\.marks;/);
  assert.match(src, /gold: QUEST_REWARD\.gold,/);
  assert.match(src, /marks: QUEST_REWARD\.marks,/);
  const start = src.indexOf("progress.rewardClaimed = true");
  const end = src.indexOf("const clearExtra", start);
  assert.ok(start > 0 && end > start, "找不到通关奖励发放段");
  const block = src.slice(start, end);
  assert.equal(/state\.player\.(gold|marks) \+= \d+/.test(block), false, "通关奖励发放不该写死数字");
});
