// 0.11.136：部署 5/5 的重试从「整轮重扫」改成「只重跑失败项」。
// 旧行为下一个 504 会让 66 个文件整体重扫一遍（限流箱上一次 4–5 分钟），
// 这个用例用本地 HTTP 服务器钉住新语义：成功项只请求 1 次，失败项按重试次数重打。
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { gzipSync } from "node:zlib";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const FILES = ["a.js", "b.js", "c.js"];

// 造一个最小站点：三个 .js + 对应 .js.gz，正文就是文件名本身（哈希校验只要两边一致）。
function makeSite() {
  const dir = mkdtempSync(join(tmpdir(), "sidecars-http-"));
  mkdirSync(join(dir, "chunks"), { recursive: true });
  for (const rel of FILES) {
    const body = `// ${rel}\n`;
    writeFileSync(join(dir, rel), body);
    writeFileSync(join(dir, `${rel}.gz`), gzipSync(body));
  }
  return dir;
}

// failPolicy(rel, count) 返回 true 表示这次请求要 503。
function startServer(siteDir, failPolicy) {
  const counts = new Map();
  const server = createServer((req, res) => {
    const rel = decodeURIComponent((req.url || "/").split("?")[0].replace(/^\//, ""));
    const count = (counts.get(rel) || 0) + 1;
    counts.set(rel, count);
    if (!FILES.includes(rel)) {
      res.writeHead(404).end("not found");
      return;
    }
    if (failPolicy(rel, count)) {
      res.writeHead(503).end("busy");
      return;
    }
    res.writeHead(200, { "Content-Encoding": "gzip", "Content-Type": "text/javascript" }).end(gzipSync(`// ${rel}\n`));
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      resolve({ server, counts, port: server.address().port });
    });
  });
}

// 必须异步起子进程：spawnSync 会卡住本进程的事件循环，同进程里的 HTTP 服务器没法回包（首版就踩了这个）。
function runCheck(port, siteDir, retries) {
  return new Promise((resolve) => {
    const child = spawn(
      "python3",
      [
        join(ROOT, "scripts/deploy-sidecars.py"),
        "http-check",
        "--base-url",
        `http://127.0.0.1:${port}`,
        "--root",
        siteDir,
        "--version",
        "9.9.9",
        "--files",
        ...FILES,
        "--require-gzip",
        "--retries",
        String(retries),
        "--retry-delay",
        "0",
        "--jobs",
        "3"
      ],
      { stdio: ["ignore", "pipe", "pipe"] }
    );
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8").on("data", (chunk) => (stdout += chunk));
    child.stderr.setEncoding("utf8").on("data", (chunk) => (stderr += chunk));
    child.on("close", (status) => resolve({ status, stdout, stderr }));
  });
}

test("重试只重跑失败项：成功项各请求 1 次，失败项按需重打", async () => {
  const site = makeSite();
  const { server, counts, port } = await startServer(site, (rel, count) => rel === "b.js" && count <= 2);
  try {
    const result = await runCheck(port, site, 2);
    assert.equal(result.status, 0, `期望退出码 0，实际 ${result.status}\n${result.stdout}\n${result.stderr}`);
    assert.equal(counts.get("a.js"), 1, `a.js 不该被重扫，实际 ${counts.get("a.js")} 次`);
    assert.equal(counts.get("c.js"), 1, `c.js 不该被重扫，实际 ${counts.get("c.js")} 次`);
    assert.equal(counts.get("b.js"), 3, `b.js 应重试到第 3 次成功，实际 ${counts.get("b.js")} 次`);
  } finally {
    server.close();
    rmSync(site, { recursive: true, force: true });
  }
});

test("始终失败时退出码非 0，且不重复扫描成功项", async () => {
  const site = makeSite();
  const { server, counts, port } = await startServer(site, (rel) => rel === "b.js");
  try {
    const result = await runCheck(port, site, 1);
    assert.notEqual(result.status, 0, `期望非 0 退出，实际 ${result.status}`);
    assert.equal(counts.get("a.js"), 1, `a.js 不该被重扫，实际 ${counts.get("a.js")} 次`);
    assert.equal(counts.get("b.js"), 2, `b.js 应打 2 次（首次 + 1 次重试），实际 ${counts.get("b.js")} 次`);
  } finally {
    server.close();
    rmSync(site, { recursive: true, force: true });
  }
});
