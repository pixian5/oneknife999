// 0.11.125：ui-suite 复用 4174 上「已有服务」前，必须确认它服务的是本仓库当前版本。
// 这里用本地起的小 http 服务模拟「旧服务」，不依赖真实站点。
// 版本来源是 `/asset-packs.json` 的 `version`（静态服务根是 `game/`，仓库根的 VERSION 不对外）。
import assert from "node:assert/strict";
import { test } from "node:test";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkServerVersion, judgeServerVersion } from "../../tools/server-version-check.mjs";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const LOCAL = readFileSync(join(ROOT, "VERSION"), "utf8").trim();

function serveVersion(version, status = 200) {
  const server = createServer((req, res) => {
    if (req.url === "/asset-packs.json") {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify({ version }));
      return;
    }
    res.writeHead(404).end();
  });
  return new Promise((done) => {
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      done({ baseUrl: `http://127.0.0.1:${port}/`, close: () => new Promise((r) => server.close(r)) });
    });
  });
}

test("同版本判 match、不喊警告", () => {
  assert.equal(judgeServerVersion({ localVersion: "0.1.2", serveVersion: "0.1.2" }).status, "match");
});

test("版本不一致判 mismatch，提示里要同时出现两边版本号", () => {
  const verdict = judgeServerVersion({ localVersion: "0.11.125", serveVersion: "0.11.90" });
  assert.equal(verdict.status, "mismatch");
  assert.match(verdict.message, /0\.11\.90/);
  assert.match(verdict.message, /0\.11\.125/);
});

test("读不到 VERSION 时只算 unknown，不误报 mismatch", () => {
  assert.equal(judgeServerVersion({ localVersion: "0.1.0", serveVersion: "", readStatus: "unknown" }).status, "unknown");
  assert.equal(judgeServerVersion({ localVersion: "", serveVersion: "0.1.0" }).status, "unknown");
});

test("真实 http：旧服务的 asset-packs.version 与本地不同 → mismatch", async () => {
  const fake = await serveVersion("0.0.1");
  try {
    const verdict = await checkServerVersion({ baseUrl: fake.baseUrl, localVersion: LOCAL });
    assert.equal(verdict.status, "mismatch");
    assert.equal(verdict.serveVersion, "0.0.1");
  } finally {
    await fake.close();
  }
});

test("真实 http：服务返回 404 时按 unknown 处理且带原因", async () => {
  const fake = await serveVersion("ignored", 404);
  try {
    const verdict = await checkServerVersion({ baseUrl: fake.baseUrl, localVersion: LOCAL });
    assert.equal(verdict.status, "unknown");
    assert.match(verdict.reason, /404/);
  } finally {
    await fake.close();
  }
});
