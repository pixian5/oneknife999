// 0.11.473：Tab 顺序量具（`npm run qa:order`）。
// 这条只锁「量具在、口径写清、只报告不判红」——逆向跳跃的数字先当读数用，别急着进门禁。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ROOT = new URL("../../", import.meta.url);
const pkg = JSON.parse(readFileSync(new URL("package.json", ROOT), "utf8"));
const tool = readFileSync(new URL("tools/focus-audit.cjs", ROOT), "utf8");

test("qa:order 已挂上 npm 脚本，走 --order 分支", () => {
  assert.equal(pkg.scripts?.["qa:order"], "node tools/focus-audit.cjs --order");
  assert.match(tool, /ORDER_ONLY/);
});

test("Tab 序列按真实按键走，不是程序化 focus", () => {
  assert.match(tool, /recordTabOrder/);
  assert.match(tool, /await page\.keyboard\.press\("Tab"\)/);
  // 循环即停：焦点陷阱会把 Tab 圈在面板里，不设出口能刷满 60 次。
  // 0.11.497：判据从「path 重复」改成「同一个元素第二次被聚焦」（TAB_STEP 的 repeat）。
  // 旧判据拿 path 比，同容器兄弟按钮 path 一模一样，走到第 2 个就被当环路截断。
  assert.match(tool, /if \(step\.repeat\) break;/);
});

test("默认只报告，严格模式才判红（0.11.474）", () => {
  // 0.11.473 一律「只报告」；0.11.474 把逆向拆成同容器 / 跨容器，并给严格模式一个开关。
  // 默认（ORDER_STRICT 未设）必须退出码 0：报告模式不许把无关场景卡成红。
  assert.equal(pkg.scripts?.["qa:order:strict"], "ORDER_STRICT=1 node tools/focus-audit.cjs --order");
  assert.match(tool, /const ORDER_STRICT = process\.env\.ORDER_STRICT === "1"/);
  // 0.11.478：判红条件扩成「同容器逆向 0 且开屏焦点都在浮层里」，两者合成 ok 再退出。
  // 0.11.490：再加一条「逃逸 0」——焦点陷阱没装时序列会走出浮层，旧口径照样全绿。
  // 0.11.491：再加「越界 0」（作用域白名单），判红条件最终长这样。
  // 0.11.493：再加「遮挡 0」——焦点站被别的层盖住时，圆环画在别人的层背后，键盘用户看不见自己停在哪。
  // 0.11.497：再加「漏站 0」——DOM 里可聚焦、Tab 一圈走不到，键盘用户永远碰不到那个按钮。
  assert.match(
    tool,
    /const ok = !ORDER_STRICT \|\| \(same === 0 && escapes === 0 && scopeMiss === 0 && occludedCount === 0 && missCount === 0 && openFocusMiss\.length === 0\)/
  );
  assert.match(tool, /process\.exit\(ok \? 0 : 1\)/);
  // 两站面板没有顺序自由度，必须被排除，否则难度面板永远红。
  assert.match(tool, /const trivial = unique <= 2/);
  assert.match(tool, /if \(now\.box === prev\.box\) backSame\.push/);
});

test("逃逸量具：Tab 跑出模态即判红，但只对真模态生效（0.11.490）", () => {
  // 逃逸只在开屏焦点落在「焦点陷阱真管的那几个容器」里时才成立。
  // 商店卡 #shopCard、侧栏、顶栏、动作条都不是模态——把它们算进逃逸会让 shop 场景假红 8 站。
  assert.match(tool, /const ORDER_TRAP_SCOPES = new Set\(\[/);
  for (const id of [
    "classModal",
    "bestiaryModal",
    "settingsModal",
    "skillModal",
    "difficultyModal",
    "abyssBlessingModal",
    "pauseOverlay",
    "itemSheet"
  ]) {
    assert.ok(tool.includes(`"${id}"`), `${id} 必须在陷阱作用域白名单里`);
  }
  assert.match(tool, /const trapped = scope && ORDER_TRAP_SCOPES\.has\(scope\)/);
  assert.match(tool, /const escapes = trapped \? steps\.filter\(\(step\) => step\.box !== scope\)/);
  // 报告与 JSON 都要带上，否则红了也看不出是哪一站跑出去的。
  assert.match(tool, /evasionsMaybe|逃逸 \$\{escapes\} 站/);
  assert.match(tool, /ESCAPE \$\{item\.scene\}/);
});

test("回绕不算逆向：循环闭合那一跳必须豁免（0.11.490）", () => {
  // 焦点陷阱把 Tab 圈住后，序列最后一跳必然从末站回到开屏焦点；竖排布局里 y 会跳回最上方。
  // 旧判据直接比 y，于是 320×480 的三张祝福卡（y 319 → 136）被判成同容器逆向。
  // 0.11.497：回绕判据也改按 key（path + 兄弟序号），否则同容器第二个兄弟会被当成「绕回来了」。
  assert.match(tool, /const wrapped = seen\.has\(now\.key \|\| now\.path\);/);
  assert.match(tool, /if \(wrapped\) \{[\s\S]*?continue;[\s\S]*?\}/);
  // 初值必须含开屏焦点——循环闭合的那一站此前从没在 steps 里出现过。
  assert.match(tool, /const seen = new Set\(\[OPEN_KEY, steps\[0\]\?\.key\]\.filter\(Boolean\)\)/);
});

test("焦点掉到 body 不能再静默收工（0.11.490）", () => {
  // 原来 TAB_STEP 对 body 返回 null 就直接 break：陷阱没装时报告只剩「2 站、两站不判」，全绿。
  // 现在补一条 @body 哨兵站，逃逸检测才看得见「屏幕上已经没有焦点框」这种最糟的形态。
  assert.match(tool, /if \(!step\) \{[\s\S]*?path: "@body"[\s\S]*?break;/);
  assert.match(tool, /label: "焦点掉到页面根"/);
});

test("作用域白名单：商店开着时 Tab 只能停在商店卡与顶栏（0.11.491）", () => {
  // 比「开屏焦点落在哪」更贴产品语义：它不是 DOM 顺序，而是「按了有用」的边界。
  assert.match(tool, /const ORDER_EXPECT_SCOPE = \{[\s\S]*?shop: \["shopCard", "header"\]/);
  assert.match(tool, /const outsideScope = allowed \? steps\.filter\(\(step\) => !allowed\.includes\(step\.box\)\)/);
  assert.match(
    tool,
    /const ok = !ORDER_STRICT \|\| \(same === 0 && escapes === 0 && scopeMiss === 0 && occludedCount === 0 && missCount === 0 && openFocusMiss\.length === 0\)/
  );
  assert.match(tool, /SCOPE \$\{item\.scene\} 焦点越出作用域/);
});
