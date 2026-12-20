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
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { readFileSync as readSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

// 0.11.129：按本文件位置定位仓库根，不用 process.cwd()（从子目录跑也能找到）。
const REPO_ROOT = fileURLToPath(new URL("../..", import.meta.url));
const SOURCE = readFileSync(path.join(REPO_ROOT, "tests", "game-entry.cjs"), "utf8");

test("game-entry 对 ERR_CONNECTION_REFUSED 直接快失败，不重试", () => {
  // 注意：注释里也会出现这个字样，不能取第一次出现的位置；以「真正判定连接拒绝的那行」为锚点。
  const anchor = 'if (String(error?.message || error).includes("ERR_CONNECTION_REFUSED"))';
  const index = SOURCE.indexOf(anchor);
  assert.notEqual(index, -1, "tests/game-entry.cjs 必须识别 ERR_CONNECTION_REFUSED（判定写在 catch 里）");
  const tail = SOURCE.slice(index, index + 600);
  assert.ok(tail.includes("throw new Error"), "识别到连接拒绝后必须直接 throw，而不是记 lastError 继续重试");
  // 提示里必须给出可执行的启动命令，否则和原始超时栈没区别。
  assert.ok(tail.includes("npm run serve"), "错误提示里必须写明 `npm run serve`");
});

test("game-entry 的提示与真实启动命令一致（port 为位置参数，不是环境变量）", () => {
  // `npm run serve` = `python3 tools/serve_static.py 4174 game`；早先版本曾误写成 `PORT=xxxx`，这里钉住。
  const serveScript = JSON.parse(readFileSync(path.join(REPO_ROOT, "package.json"), "utf8")).scripts.serve;
  assert.ok(/serve_static\.py\s+4174\s+game/.test(serveScript), `serve 脚本已变，请同步提示文案：${serveScript}`);
  assert.ok(SOURCE.includes("serve_static.py 4174 game"), "提示里应写出真实命令，避免再出现 PORT=xxxx 这种不存在的用法");
});

// 0.11.126：单条 UI 脚本也要在开局前核对一次服务端版本（只警告不阻断）。
test("preflightServer 对旧服务给出 mismatch，且同一进程只查一次", async () => {
  const require = createRequire(import.meta.url);
  const { preflightServer } = require("../game-entry.cjs");
  // 模拟一个「跑到旧版本」的站点
  const server = createServer((req, res) => {
    if (req.url === "/asset-packs.json") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ version: "0.0.1" }));
      return;
    }
    res.writeHead(404).end();
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const baseUrl = `http://127.0.0.1:${server.address().port}/`;
  const warn = console.warn;
  const calls = [];
  console.warn = (...args) => calls.push(args.join(" "));
  try {
    const first = await preflightServer(baseUrl);
    assert.equal(first.status, "mismatch", "旧服务版本必须判 mismatch");
    assert.equal(calls.length, 1, "第一次预检应打一条警告");
    assert.match(calls[0], /0\.0\.1/, "警告里要有服务端版本号");
    // 第二次调用命中缓存：不再请求、不再重复刷屏
    const second = await preflightServer(baseUrl);
    assert.equal(second, first);
    assert.equal(calls.length, 1, "同一进程只应警告一次");
  } finally {
    console.warn = warn;
    await new Promise((done) => server.close(done));
  }
});

// 0.11.127：本地版本必须按「脚本所在仓库根」读，而不是 process.cwd()。
// 从子目录跑单条用例是常见操作（例如 cd tests && node ui-smoke.cjs），旧实现会读不到 VERSION → 预检静默失效。
test("preflightServer 不依赖 cwd：换到临时目录仍能读到本地版本", async () => {
  const require = createRequire(import.meta.url);
  const modulePath = require.resolve("../game-entry.cjs");
  const localVersion = readSync(new URL("../../VERSION", import.meta.url), "utf8").trim();
  const server = createServer((req, res) => {
    if (req.url === "/asset-packs.json") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ version: localVersion }));
      return;
    }
    res.writeHead(404).end();
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const baseUrl = `http://127.0.0.1:${server.address().port}/`;
  const originalCwd = process.cwd();
  delete require.cache[modulePath]; // 清掉一次性 promise，重新走预检
  try {
    process.chdir(tmpdir());
    const { preflightServer } = require("../game-entry.cjs");
    const verdict = await preflightServer(baseUrl);
    assert.equal(verdict.status, "match", "cwd 不是仓库根时也必须读到本地 VERSION 并判 match");
  } finally {
    process.chdir(originalCwd);
    delete require.cache[modulePath];
    await new Promise((done) => server.close(done));
  }
});

// 0.11.130：服务没起时，预检不该再喊「读不到版本」，否则会把 enterGame 的快失败提示埋掉。
test("服务没起时预检保持安静，不刷「无法读取版本」", async () => {
  const require = createRequire(import.meta.url);
  const modulePath = require.resolve("../game-entry.cjs");
  // 挑一个几乎不可能被监听的高位端口，模拟「服务没起」
  const baseUrl = "http://127.0.0.1:59999/";
  const warn = console.warn;
  const calls = [];
  console.warn = (...args) => calls.push(args.join(" "));
  delete require.cache[modulePath];
  try {
    const { preflightServer, isConnectionRefused } = require("../game-entry.cjs");
    assert.equal(isConnectionRefused("fetch failed"), true, "fetch failed 应识别为连接被拒");
    assert.equal(isConnectionRefused("HTTP 500"), false, "HTTP 错误不是连接被拒，仍应提示");
    const verdict = await preflightServer(baseUrl);
    assert.equal(verdict.status, "unknown", "连不上时只能是 unknown");
    assert.deepEqual(calls, [], "服务没起时预检不应打印任何提示，交给 enterGame 快失败统一说明");
  } finally {
    console.warn = warn;
    delete require.cache[modulePath];
  }
});
