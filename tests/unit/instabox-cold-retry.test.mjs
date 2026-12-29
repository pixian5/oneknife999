// 0.11.447：部署侧的「冷却自愈」契约。
// 现场教训：沙箱冷却时根路径 200 但正文是 `This URL is not published.`，
// 旧脚本会一路跑到 http-check 才报「某资源断言失败」，看不出是箱体睡着；
// 现在改成先判正文 → 退 3（专门的冷却码）→ retry 包装器自动重发。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const deploy = readFileSync(new URL("../../tools/deploy-instabox.sh", import.meta.url), "utf8");
const retry = readFileSync(new URL("../../tools/deploy-instabox-retry.sh", import.meta.url), "utf8");

test("deploy-instabox.sh 在 PASS 之前跑 keepalive 判定，冷却退 3", () => {
  const keepaliveIdx = deploy.indexOf("instabox-keepalive.mjs --once");
  const passIdx = deploy.indexOf('"DEPLOY PASS version=');
  assert.ok(keepaliveIdx > 0, "必须调用 keepalive 判定");
  assert.ok(passIdx > keepaliveIdx, "判定必须排在 DEPLOY PASS 之前");
  assert.match(deploy, /exit 3/, "冷却要用专门的退出码 3，与构建失败（1）区分");
  assert.match(deploy, /DEPLOY COLD/, "冷却要有独立的日志前缀，便于日志检索");
});

test("retry 包装器：只有退 3 才重试，其它错误立即失败", () => {
  assert.match(retry, /ONEKNIFE_COLD_ATTEMPTS:-3/, "默认重试次数应为 3");
  assert.match(retry, /if \[\[ "\$rc" != "3" \]\]/, "非冷却错误必须立刻退出，不能掩盖真问题");
  assert.match(retry, /sleep "\$DELAY"/, "重发之间要留间隔，让箱体先醒");
  assert.match(retry, /连续 \$ATTEMPTS 次都撞上冷却/, "耗尽次数要给可行动的结论");
});
