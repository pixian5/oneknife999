// 0.11.42 源码契约：职业卡上的「生命 / 资源」必须与职业数值同源。
// 背景：0.11.7 把法师生命 235→90，但 game/index.html 的静态卡没有跟着改，
// 新玩家选法师时看到「生命 235」，进游戏只有 90，一碰就死还以为是 bug。
// 静态卡是首屏内联的（不能等 main.js 渲染），所以只能靠这条契约把两处钉在一起。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../../game/index.html", import.meta.url), "utf8");

// 职业数值走真实模块，避免测试里再抄一份数字（抄一份就又多了一个漂移点）。
const CLASS_MODULES = {
  warrior: "../../game/src/classes/warrior.js",
  mage: "../../game/src/classes/mage.js",
  taoist: "../../game/src/classes/taoist.js"
};

function cardBlock(classId) {
  const start = html.indexOf(`data-class="${classId}"`);
  assert.ok(start > -1, `index.html 缺少 ${classId} 职业卡`);
  return html.slice(start, html.indexOf("</button>", start));
}

test("三张职业卡的生命与资源文案和职业数值一致", async () => {
  for (const [classId, path] of Object.entries(CLASS_MODULES)) {
    const hero = (await import(path)).default;
    const block = cardBlock(classId);
    const stat = block.match(/<span class="class-stat">(.+?)<\/span>/)?.[1];
    assert.ok(stat, `${classId} 职业卡缺少 class-stat 文案`);
    assert.equal(
      stat,
      `生命 ${hero.hp} · ${hero.resourceName} ${hero.resource}`,
      `${classId} 职业卡写的是「${stat}」，职业数值是「生命 ${hero.hp} · ${hero.resourceName} ${hero.resource}」`
    );
  }
});

test("三张职业卡的标题与副标题和职业数值一致", async () => {
  for (const [classId, path] of Object.entries(CLASS_MODULES)) {
    const hero = (await import(path)).default;
    const block = cardBlock(classId);
    assert.equal(block.match(/<h3>(.+?)<\/h3>/)?.[1], hero.name, `${classId} 职业卡名字漂移`);
    assert.equal(block.match(/<p>(.+?)<\/p>/)?.[1], hero.subtitle, `${classId} 职业卡副标题漂移`);
  }
});
