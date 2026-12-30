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
  assert.match(tool, /steps\.some\(\(item\) => item\.path === step\.path\)\) break;/);
});

test("默认只报告，严格模式才判红（0.11.474）", () => {
  // 0.11.473 一律「只报告」；0.11.474 把逆向拆成同容器 / 跨容器，并给严格模式一个开关。
  // 默认（ORDER_STRICT 未设）必须退出码 0：报告模式不许把无关场景卡成红。
  assert.equal(pkg.scripts?.["qa:order:strict"], "ORDER_STRICT=1 node tools/focus-audit.cjs --order");
  assert.match(tool, /const ORDER_STRICT = process\.env\.ORDER_STRICT === "1"/);
  // 0.11.478：判红条件扩成「同容器逆向 0 且开屏焦点都在浮层里」，两者合成 ok 再退出。
  assert.match(tool, /const ok = !ORDER_STRICT \|\| \(same === 0 && openFocusMiss\.length === 0\)/);
  assert.match(tool, /process\.exit\(ok \? 0 : 1\)/);
  // 两站面板没有顺序自由度，必须被排除，否则难度面板永远红。
  assert.match(tool, /const trivial = unique <= 2/);
  assert.match(tool, /if \(now\.box === prev\.box\) backSame\.push/);
});
