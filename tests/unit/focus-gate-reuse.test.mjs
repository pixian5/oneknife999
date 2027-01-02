// 0.11.505：门禁结果复用（gate receipt）的行为契约。
// 为什么值得单测：复用省 80s/通道，但「复用」一旦判错就是**把别人的绿当成自己的绿**——
// 产物哪怕只改一个字节也必须失效重跑。这里用真跑脚本（临时目录里搭最小工程）钉死三条：
//   ① 没有收据 → 必须重跑；② 收据 sha 一致 → 可以复用；③ 产物动一个字节 → 立刻失效。
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));
const CHECK = path.join(ROOT, "tools", "focus-gate-check.sh");

function scaffold() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gateguard-"));
  fs.mkdirSync(path.join(dir, "tools"), { recursive: true });
  fs.mkdirSync(path.join(dir, "game"), { recursive: true });
  fs.copyFileSync(CHECK, path.join(dir, "tools", "focus-gate-check.sh"));
  fs.writeFileSync(path.join(dir, "game", "main.js"), "console.log(1);\n");
  fs.writeFileSync(path.join(dir, "game", "index.html"), "<html></html>\n");
  return dir;
}

function run(dir, args = [], env = {}) {
  try {
    const out = execFileSync("bash", [path.join(dir, "tools", "focus-gate-check.sh"), ...args], {
      cwd: dir,
      encoding: "utf8",
      env: { ...process.env, FOCUS_VIEWPORTS: "", ...env }
    });
    return { status: 0, out };
  } catch (error) {
    return { status: error.status ?? 1, out: `${error.stdout || ""}` };
  }
}

function writeReceipt(dir, sha, viewports = "1280x800,320x480", baselines) {
  fs.mkdirSync(path.join(dir, "dist"), { recursive: true });
  const receipt = { version: "9.9.9", artifactSha: sha, viewports, at: "2026-01-01T00:00:00.000Z" };
  if (baselines) receipt.baselines = baselines;
  fs.writeFileSync(path.join(dir, "dist", "focus-gate.json"), JSON.stringify(receipt));
}

test("没有收据时必须重跑，且提示里说清原因", () => {
  const dir = scaffold();
  const { status, out } = run(dir, [], { FOCUS_VIEWPORTS: "1280x800,320x480" });
  assert.equal(status, 1, out);
  assert.match(out, /没有收据/, out);
});

test("收据 sha 与视口都一致时复用；产物改一个字节立刻失效", () => {
  const dir = scaffold();
  const sha = run(dir, ["--print-sha"]).out.trim();
  assert.match(sha, /^[0-9a-f]{64}$/, `--print-sha 应输出 64 位 sha，实际：${sha}`);

  writeReceipt(dir, sha);
  const hit = run(dir, [], { FOCUS_VIEWPORTS: "1280x800,320x480" });
  assert.equal(hit.status, 0, hit.out);
  assert.match(hit.out, /复用门禁结果/, hit.out);

  // 只加一个字符，收据必须失效
  fs.appendFileSync(path.join(dir, "game", "main.js"), "\n");
  const miss = run(dir, [], { FOCUS_VIEWPORTS: "1280x800,320x480" });
  assert.equal(miss.status, 1, miss.out);
  assert.match(miss.out, /产物变了/, miss.out);
});

test("视口集合变了也失效：两档扩成四档不能复用两档的结论", () => {
  const dir = scaffold();
  const sha = run(dir, ["--print-sha"]).out.trim();
  writeReceipt(dir, sha, "1280x800,320x480");
  const { status, out } = run(dir, [], { FOCUS_VIEWPORTS: "all" });
  assert.equal(status, 1, out);
  assert.match(out, /视口集合不同/, out);
});

test("FOCUS_GATE_FORCE=1 强制重跑，收据再匹配也不复用", () => {
  const dir = scaffold();
  const sha = run(dir, ["--print-sha"]).out.trim();
  writeReceipt(dir, sha);
  const { status, out } = run(dir, [], { FOCUS_GATE_FORCE: "1", FOCUS_VIEWPORTS: "1280x800,320x480" });
  assert.equal(status, 1, out);
  assert.match(out, /强制重跑/, out);
});

test("收据坏了（JSON 不通）按「没收到」处理，不当成可复用", () => {
  const dir = scaffold();
  fs.mkdirSync(path.join(dir, "dist"), { recursive: true });
  fs.writeFileSync(path.join(dir, "dist", "focus-gate.json"), "{ not json");
  const { status, out } = run(dir, [], { FOCUS_VIEWPORTS: "1280x800,320x480" });
  assert.equal(status, 1, out);
});

test("两条部署通道都先问收据，且门禁脚本会落收据", () => {
  const tencent = fs.readFileSync(path.join(ROOT, "tools", "deploy-tencent.sh"), "utf8");
  const instabox = fs.readFileSync(path.join(ROOT, "tools", "deploy-instabox.sh"), "utf8");
  for (const [name, script] of [
    ["腾讯云", tencent],
    ["Instabox", instabox]
  ]) {
    assert.match(script, /focus-gate-check\.sh/, `${name}通道没接收据复用`);
    // 复用必须排在真正跑门禁之前（elif 链），不能跑了门禁再问收据
    assert.match(
      script,
      /if bash tools\/focus-gate-check\.sh; then[\s\S]{0,200}elif bash tools\/focus-dump-release\.sh/,
      `${name}通道复用与重跑的先后顺序不对`
    );
  }
  const release = fs.readFileSync(path.join(ROOT, "tools", "focus-dump-release.sh"), "utf8");
  assert.match(release, /focus-gate\.json/, "门禁脚本没落收据文件");
  assert.match(release, /artifactSha/, "收据里必须有产物 sha");
  assert.match(release, /viewports/, "收据里必须有视口集合");
});

test("两个脚本的默认视口集合必须一致，且是四档（0.11.506 四档常态化）", () => {
  // 不一致的后果很隐蔽：收据写的是四档、校验按两档算，永远对不上，就退化成「每次都重跑」，
  // 或者更糟——校验按两档算、收据按两档写，四档的结论被当成两档的绿。
  const pick = (rel) => {
    const src = fs.readFileSync(path.join(ROOT, rel), "utf8");
    const hit = src.match(/FOCUS_VIEWPORTS:-\$\{ORDER_VIEWPORT:-([^}]+)\}/) || src.match(/FOCUS_VIEWPORTS:-([0-9x,]+)/);
    return hit ? hit[1] : "";
  };
  const releaseDefault = pick("tools/focus-dump-release.sh");
  const checkDefault = pick("tools/focus-gate-check.sh");
  assert.ok(releaseDefault, "解析不到 focus-dump-release.sh 的默认视口");
  assert.equal(checkDefault, releaseDefault, "两个脚本默认视口集合不一致");
  assert.deepEqual(releaseDefault.split(","), ["1280x800", "320x480", "844x390", "390x844"]);
});

// 0.11.511：收据摘要（--summary）供部署日志使用：只读收据、不算产物 sha、不判复用，退出码恒 0。
test("--summary：读出 sha12 / 档数 / 归一化后的基线（0.11.511）", () => {
  const dir = scaffold();
  const sha = "a6504c86a340c5111f537aedb508aa3fc23948b56853c508317ee1fac74386ed";
  writeReceipt(dir, sha, "1280x800,320x480,844x390,390x844", {
    "1280x800": "0.11.509 → 0.11.510",
    "320x480": "0.11.509 → 0.11.510",
    "844x390": "0.11.509 → 0.11.510",
    "390x844": "0.11.509 → 0.11.510"
  });
  const { status, out } = run(dir, ["--summary"], { FOCUS_VIEWPORTS: "1280x800,320x480" });
  assert.equal(status, 0, out);
  assert.equal(out, "sha=a6504c86a340 views=4 baselines=0.11.509→0.11.510");
});

test("--summary：基线不一致/首档/无 baselines 字段各有说法（0.11.511）", () => {
  const dir = scaffold();
  const sha = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
  writeReceipt(dir, sha, "1280x800,320x480", { "1280x800": "0.11.509 → 0.11.510", "320x480": "首档" });
  let res = run(dir, ["--summary"], {});
  assert.equal(res.status, 0, res.out);
  assert.equal(res.out, "sha=0123456789ab views=2 baselines=1280x800:0.11.509→0.11.510,320x480:首档");

  // 旧收据（0.11.510 以前）没有 baselines 字段 → unknown，不报错
  writeReceipt(dir, sha, "1280x800,320x480");
  res = run(dir, ["--summary"], {});
  assert.equal(res.status, 0, res.out);
  assert.equal(res.out, "sha=0123456789ab views=2 baselines=unknown");
});

test("--summary：没有收据或收据坏了给占位，退出码仍为 0（0.11.511）", () => {
  const dir = scaffold();
  let res = run(dir, ["--summary"], {});
  assert.equal(res.status, 0, res.out);
  assert.equal(res.out, "sha=? views=? baselines=?");
  fs.mkdirSync(path.join(dir, "dist"), { recursive: true });
  fs.writeFileSync(path.join(dir, "dist", "focus-gate.json"), "{ not json");
  res = run(dir, ["--summary"], {});
  assert.equal(res.status, 0, res.out);
  assert.equal(res.out, "sha=? views=? baselines=?");
});

test("两条部署通道的 DEPLOY 行都带 gate 收据摘要（0.11.511）", () => {
  const tencent = fs.readFileSync(path.join(ROOT, "tools", "deploy-tencent.sh"), "utf8");
  const instabox = fs.readFileSync(path.join(ROOT, "tools", "deploy-instabox.sh"), "utf8");
  for (const [name, script] of [
    ["腾讯云", tencent],
    ["Instabox", instabox]
  ]) {
    // 三种模式：复用 reuse / 现场跑 run / 跳过 skip（默认 skip）
    assert.match(script, /GATE_MODE="reuse"/, `${name}通道没记录复用模式`);
    assert.match(script, /GATE_MODE="run"/, `${name}通道没记录重跑模式`);
    assert.match(script, /GATE_FIELDS="gate=skip"/, `${name}通道跳过时没有 gate=skip 兜底`);
    assert.match(
      script,
      /GATE_FIELDS="gate=\$GATE_MODE \$\(bash tools\/focus-gate-check\.sh --summary\)"/,
      `${name}通道没把 --summary 拼进 GATE_FIELDS`
    );
  }
  assert.match(
    tencent,
    /DEPLOY OK v\$TARGET_VERSION \| \$BASE_URL \| server_name=\$SERVER_NAME \| \$GATE_FIELDS \| 备份/,
    "腾讯云 DEPLOY OK 行没带 GATE_FIELDS"
  );
  assert.match(
    instabox,
    /DEPLOY PASS version=\$VERSION commit=\$COMMIT bootBr=\$ACTUAL_BYTES bootReqs=\$COUNT \$BOOT_FIELDS host=\$HOST \$GATE_FIELDS/,
    "Instabox DEPLOY PASS 行没带 BOOT_FIELDS/GATE_FIELDS"
  );
});
