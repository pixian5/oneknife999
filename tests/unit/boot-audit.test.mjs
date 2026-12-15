// 首屏 6 请求审计的契约测试（0.10.52 工具补丁，0.11.90 由 7 收到 6）：
// 硬约束是“净变化只能按 6 文件合计”；缺文件/重复 chunk 必须直接失败，
// 单文件模式必须明确标「未计净变化」，避免再出现只减 vendor 就算首屏收益的错误。
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { BOOT_REQUEST_KEYS, resolveBootRequestFiles, sumBootRequestBytes } from "../../tools/boot-request-set.mjs";

const AUDIT_SCRIPT = fileURLToPath(new URL("../../tools/audit-boot-delta.mjs", import.meta.url));
const SIZES = [100, 200, 300, 400, 500, 600];

function makeBuild(dir, sizes = SIZES) {
  mkdirSync(join(dir, "chunks"), { recursive: true });
  const files = [
    ["main.js.br", sizes[0]],
    ["vendor.js.br", sizes[1]],
    ["chunks/start-map.js.br", sizes[2]],
    ["chunks/class-warrior.js.br", sizes[3]],
    ["chunks/render.js.br", sizes[4]],
    ["chunks/render-hud-test.js.br", sizes[5]]
  ];
  for (const [file, size] of files) writeFileSync(join(dir, file), Buffer.alloc(size));
  // 必须由正则排除，不能被算进 6 请求。
  writeFileSync(join(dir, "chunks/render-hud-panels.js.br"), Buffer.alloc(9999));
  return dir;
}

function withTempBuild(fn) {
  const root = mkdtempSync(join(tmpdir(), "oneknife-boot-audit-"));
  try {
    return fn(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("boot-request-set：固定 6 个 key，面板 chunk 不计入", () => {
  withTempBuild((dir) => {
    makeBuild(dir);
    const files = resolveBootRequestFiles(dir);
    assert.deepEqual(
      files.map((file) => file.key),
      BOOT_REQUEST_KEYS
    );
    assert.equal(files.length, 6);
    assert.equal(
      sumBootRequestBytes(files),
      SIZES.reduce((sum, size) => sum + size, 0)
    );
  });
});

test("boot-request-set：缺首屏文件必须抛错，已移出的 monster-data 不再计入", () => {
  withTempBuild((dir) => {
    makeBuild(dir);
    rmSync(join(dir, "main.js.br"));
    assert.throws(() => resolveBootRequestFiles(dir), /缺少 main/);
  });
  withTempBuild((dir) => {
    makeBuild(dir);
    rmSync(join(dir, "chunks/render-hud-test.js.br"));
    assert.throws(() => resolveBootRequestFiles(dir), /render-hud/);
  });
  // 0.11.90：monster-data 已不在集合里，多出来的侧车无所谓——只要它不挤进 6 项。
  withTempBuild((dir) => {
    makeBuild(dir);
    writeFileSync(join(dir, "chunks/monster-data-extra.js.br"), Buffer.alloc(10));
    assert.equal(resolveBootRequestFiles(dir).length, 6);
  });
});

test("inject-prefetch：菜单期预取清单不得再包含 monster-data", () => {
  // 0.11.90 把 monster-data 移出首屏，若只改 boot-request-set 而忘了预取清单，
  // 就会出现「预算账上少了 5KB、浏览器首屏照样下载」的账实不符。
  const source = readFileSync(new URL("../../tools/inject-prefetch.mjs", import.meta.url), "utf8");
  assert.equal(source.includes('pick("monster-data"'), false, "菜单期预取清单不该再挑 monster-data");
  const criticalBlock = source.slice(source.indexOf("const critical = ["), source.indexOf("const wanted = ["));
  assert.equal(/monster-data/.test(criticalBlock), false, "critical（菜单期并行预取）里不能再有 monster-data");
});

test("audit-boot-delta：完整模式算净变化，单文件模式带未计净变化", () => {
  withTempBuild((dir) => {
    const before = makeBuild(join(dir, "before"));
    const after = makeBuild(join(dir, "after"), [100, 250, 300, 400, 500, 600]);
    const full = execFileSync(process.execPath, [AUDIT_SCRIPT, "--before", before, "--after", after], { encoding: "utf8" });
    assert.match(full, /6 请求净变化：\+50B \[已计净变化\]/);
    const partial = execFileSync(process.execPath, [AUDIT_SCRIPT, "--before", before, "--after", after, "--file", "vendor"], {
      encoding: "utf8"
    });
    assert.match(partial, /\+50B \[未计净变化\]/);
    assert.match(partial, /不能作为首屏优化结论/);
  });
});
