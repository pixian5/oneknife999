// 0.11.351：装备掉落文案必须带「词缀 N 条」。
// 起因：深层装备 100% 是橙（品质提档后全顶橙），颜色不再携带信息；而实测深层装备平均只有 0.46 条词缀
// （常规/烬火 0.40–0.48、灰烬 0.67–0.71），玩家判断「这件值不值得按 F」只剩词缀条数这一条线索。
// 这份看守锁：① 只有装备才带词缀标记；② 无词缀时不出现「词缀 0 条」；③ 文案顺序与既有「档位倍率」不冲突。
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const main = await readFile(new URL("../../game/src/main.js", import.meta.url), "utf8");

test("词缀标记只在装备上计算，且 0 条时不输出", () => {
  const body = main.match(/const affixCount = [^\n]+\n\s*const affixTag = [^\n]+/);
  assert.ok(body, "找不到 affixCount / affixTag 的构造");
  assert.match(body[0], /isEquipmentDrop\(item\) \? item\.affixes\?\.length \|\| 0 : 0/, "词缀条数只能取装备的词缀");
  assert.match(body[0], /affixCount \? `（词缀 \$\{affixCount\} 条）` : ""/, "0 条时不得输出「词缀 0 条」");
});

test("掉落日志把词缀标记接在档位标记之后、拾取提示之前", () => {
  const logLine = main.match(/\$\{source\.name\} 掉落 <b[^\n]+/);
  assert.ok(logLine, "找不到掉落日志文案");
  const text = logLine[0];
  const tierAt = text.indexOf("${tier}");
  const affixAt = text.indexOf("${affixTag}");
  // 0.11.534：拾取提示改为读取当前键位（默认 F 仍渲染为「按 F 拾取」），源码不再写死字母 F。
  const pickAt = text.indexOf('按 ${keyLabel("pickup")} 拾取');
  assert.ok(pickAt >= 0, "找不到动态拾取提示（keyLabel(\"pickup\")）");
  assert.ok(tierAt >= 0 && affixAt > tierAt, "词缀标记要排在档位标记之后");
  assert.ok(pickAt > affixAt, "词缀标记要排在拾取提示之前");
});

test("拾取 toast 的「含 N 条词缀」保持原样（两处读数不许互相顶掉）", () => {
  assert.match(main, /含 \$\{item\.affixes\.length\} 条词缀/, "拾取 toast 的既有口径不能丢");
});
