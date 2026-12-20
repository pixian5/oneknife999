// 0.11.122：UI 用例的「服务没起」快失败守卫。
// 背景：所有 UI 用例都经 `tests/game-entry.cjs` 的 `enterGame()` 开局。本地忘了 `npm run serve` 时，
// goto 只会拿到 ERR_CONNECTION_REFUSED，老逻辑重试 3 次、每次再 reload，最后抛一个 20s 超时栈，
// 看起来像「页面坏了」而不是「服务没起」——0.11.121 复核时就踩了两次，白等 1 分钟。
// 规则：`game-entry.cjs` 必须在 catch 里识别 ERR_CONNECTION_REFUSED 并直接抛出带命令的提示，
// 不许回落到 3 次重试。这是源码字符串断言（行为本身要真起/停服务才能验，不适合放进单测）。
import { readFileSync } from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { test } from "node:test";

const SOURCE = readFileSync(path.join(process.cwd(), "tests", "game-entry.cjs"), "utf8");

test("game-entry 对 ERR_CONNECTION_REFUSED 直接快失败，不重试", () => {
  const index = SOURCE.indexOf("ERR_CONNECTION_REFUSED");
  assert.notEqual(index, -1, "tests/game-entry.cjs 必须识别 ERR_CONNECTION_REFUSED");
  const tail = SOURCE.slice(index, index + 600);
  assert.ok(tail.includes("throw new Error"), "识别到连接拒绝后必须直接 throw，而不是记 lastError 继续重试");
  // 提示里必须给出可执行的启动命令，否则和原始超时栈没区别。
  assert.ok(tail.includes("npm run serve"), "错误提示里必须写明 `npm run serve`");
});

test("game-entry 的提示与真实启动命令一致（port 为位置参数，不是环境变量）", () => {
  // `npm run serve` = `python3 tools/serve_static.py 4174 game`；早先版本曾误写成 `PORT=xxxx`，这里钉住。
  const serveScript = JSON.parse(readFileSync(path.join(process.cwd(), "package.json"), "utf8")).scripts.serve;
  assert.ok(/serve_static\.py\s+4174\s+game/.test(serveScript), `serve 脚本已变，请同步提示文案：${serveScript}`);
  assert.ok(SOURCE.includes("serve_static.py 4174 game"), "提示里应写出真实命令，避免再出现 PORT=xxxx 这种不存在的用法");
});
