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

test("逆向跳跃只报告，不判红", () => {
  assert.match(tool, /只报告，不判红/);
  const orderExit = tool.slice(tool.indexOf("if (ORDER_ONLY) {"));
  assert.match(orderExit, /process\.exit\(0\)/, "--order 分支必须是退出码 0");
});
