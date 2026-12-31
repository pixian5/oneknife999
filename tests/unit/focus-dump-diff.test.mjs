// 0.11.500：跨版本 dump 比对的契约。
// 为什么要单测：这工具的价值全在「三类变化都看得出来」——新增站、消失站、位移（漏站变化另算）。
// 只要有一条哑了，跨版本核对就又会退回到人工翻 JSON。
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const ROOT = path.resolve(import.meta.dirname, "..", "..");
const TOOL = path.join(ROOT, "tools", "focus-dump-diff.mjs");

function dump({ tabs, missed = [], scene = "hud", viewport = "1280x800" }) {
  return {
    viewport,
    touch: false,
    at: "2026-12-31T00:00:00.000Z",
    stops: tabs.length,
    missed,
    scenes: [{ scene, stops: tabs.length, unique: tabs.length, overlay: "none", domCount: tabs.length, tabs, missed }]
  };
}

// 0.11.502：多档门禁要「按视口」取那份归档，而不是永远跟着最新一份的视口走。
function runArchive(files, args, version = "") {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dumparch-"));
  fs.mkdirSync(path.join(dir, "dist", "focus-dump"), { recursive: true });
  if (version) fs.writeFileSync(path.join(dir, "VERSION"), `${version}\n`);
  for (const [name, payload] of files) {
    fs.writeFileSync(path.join(dir, "dist", "focus-dump", name), JSON.stringify(payload));
  }
  try {
    const out = execFileSync(process.execPath, [TOOL, ...args], { encoding: "utf8", cwd: dir });
    return { status: 0, out };
  } catch (error) {
    return { status: error.status ?? 1, out: `${error.stdout || ""}` };
  }
}

function run(a, b) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dumpdiff-"));
  const fa = path.join(dir, "a.json");
  const fb = path.join(dir, "b.json");
  fs.writeFileSync(fa, JSON.stringify(a));
  fs.writeFileSync(fb, JSON.stringify(b));
  try {
    const out = execFileSync(process.execPath, [TOOL, fa, fb], { encoding: "utf8" });
    return { status: 0, out };
  } catch (error) {
    return { status: error.status ?? 1, out: `${error.stdout || ""}` };
  }
}

test("新增站 / 消失站 / 位移 / 漏站变化都能报出来，且有消失站时退出码为 1", () => {
  const base = dump({
    tabs: [
      { path: "#a>button", key: "k1", label: "甲", top: 40, left: 10, h: 24 },
      { path: "#a>button", key: "k2", label: "乙", top: 80, left: 10, h: 24 }
    ]
  });
  const next = dump({
    tabs: [
      { path: "#a>button", key: "k1", label: "甲", top: 64, left: 10, h: 24 },
      { path: "#a>button", key: "k3", label: "丙", top: 120, left: 10, h: 24 }
    ],
    missed: ["#a>button~9"]
  });
  const { status, out } = run(base, next);
  assert.equal(status, 1, "有消失站 + 新增漏站时应当返回 1，才能当守卫挂进脚本");
  // 0.11.501：站点身份改成「path + label」（编号 ~N 会随规则变化，按 key 比会把整批站判成消失+新增）
  assert.match(out, /\+ 新增站 #a>button「丙」/, out);
  assert.match(out, /- 消失站 #a>button「乙」/, out);
  assert.match(out, /~ 位移 #a>button「甲」：\(10,40\) → \(10,64\) 位移 24px/, out);
  assert.match(out, /! 新增漏站 #a>button~9/, out);
  assert.match(out, /DIFF 新增 1 \/ 消失 1 \/ 位移 1 \/ 漏站变化 \+1/, out);
});

test("两份完全一样时安静通过（退出码 0、不编造差异）", () => {
  const same = dump({ tabs: [{ path: "#a>button", key: "k1", label: "甲", top: 40, left: 10, h: 24 }] });
  const { status, out } = run(same, same);
  assert.equal(status, 0, out);
  assert.match(out, /DIFF 新增 0 \/ 消失 0 \/ 位移 0 \/ 漏站变化 0/, out);
});

test("小于位移阈值（4px）的抖动不算位移", () => {
  const base = dump({ tabs: [{ path: "#a>button", key: "k1", label: "甲", top: 40, left: 10, h: 24 }] });
  const jitter = dump({ tabs: [{ path: "#a>button", key: "k1", label: "甲", top: 43, left: 12, h: 24 }] });
  const { out } = run(base, jitter);
  assert.doesNotMatch(out, /位移 k1/, out);
});

test("视口不同要显式警告（避免拿桌面档跟小屏档比站点数）", () => {
  const desktop = dump({ tabs: [{ path: "#a>button", key: "k1", label: "甲", top: 40, left: 10, h: 24 }] });
  const mobile = dump({ tabs: [{ path: "#b>button", key: "k9", label: "丁", top: 40, left: 10, h: 24 }], viewport: "390x844" });
  const { out } = run(desktop, mobile);
  assert.match(out, /视口不同/, out);
});

test("编号规则变化（key 全变、站点不变）不应判成消失 + 新增", () => {
  // 0.11.500 把兄弟编号从「按候选顺序」改成「结构顺位」，实测 0.11.500 → 0.11.501 按 key 比会报
  // 「消失 66 / 新增 26」，全是编号位移。身份用 path + label 后这类变化必须安静通过。
  const before = dump({
    tabs: [
      { path: "#keybindList>button.keybind-key", key: "#keybindList>button.keybind-key", label: "1", top: 281, left: 824, h: 24 },
      { path: "#keybindList>button.keybind-key~2", key: "#keybindList>button.keybind-key~2", label: "2", top: 287, left: 824, h: 24 }
    ]
  });
  const after = dump({
    tabs: [
      { path: "#keybindList>button.keybind-key", key: "#keybindList>button.keybind-key~3", label: "1", top: 281, left: 824, h: 24 },
      { path: "#keybindList>button.keybind-key~2", key: "#keybindList>button.keybind-key~2", label: "2", top: 287, left: 824, h: 24 }
    ]
  });
  const { status, out } = run(before, after);
  assert.equal(status, 0, out);
  assert.match(out, /DIFF 新增 0 \/ 消失 0 \/ 位移 0/, out);
});

test("同一 path 但 label 不同的兄弟，仍要能分出消失与新增", () => {
  const before = dump({
    tabs: [
      { path: "#skillBar>button.skill-button", key: "a", label: "雷矛术", top: 10, left: 10, h: 24 },
      { path: "#skillBar>button.skill-button", key: "b", label: "焰痕地带", top: 10, left: 60, h: 24 }
    ]
  });
  const after = dump({
    tabs: [{ path: "#skillBar>button.skill-button", key: "a", label: "雷矛术", top: 10, left: 10, h: 24 }]
  });
  const { status, out } = run(before, after);
  assert.equal(status, 1, out);
  assert.match(out, /- 消失站 #skillBar>button.skill-button「焰痕地带」/, out);
});

test("--viewport= 指定视口时按该视口取最新两份，不跟着最新文件的视口走（0.11.502）", () => {
  const smallOld = dump({ viewport: "320x480", tabs: [{ path: "#a", key: "a", label: "甲", top: 1, left: 1 }] });
  const smallNew = dump({ viewport: "320x480", tabs: [{ path: "#a", key: "a", label: "甲", top: 1, left: 1 }] });
  const deskNew = dump({ viewport: "1280x800", tabs: [{ path: "#a", key: "a", label: "甲", top: 1, left: 1 }] });
  const { status, out } = runArchive(
    [
      ["0.11.501-1280x800.json", deskNew],
      ["0.11.502-320x480.json", smallNew],
      ["0.11.500-320x480.json", smallOld]
    ],
    ["--viewport=320x480"]
  );
  assert.equal(status, 0, out);
  assert.match(out, /\[视口 320x480\]/, out);
  assert.match(out, /0\.11\.500-320x480\.json/, out);
  assert.match(out, /0\.11\.502-320x480\.json/, out);
  assert.equal(/1280x800\.json（1280x800/.test(out), false, "不该拿桌面档跟小屏档比");
});

test("--viewport= 指定视口只有一份归档时按「首次归档」跳过，不算失败（0.11.502）", () => {
  const only = dump({ viewport: "390x844", tabs: [{ path: "#a", key: "a", label: "甲", top: 1, left: 1 }] });
  const { status, out } = runArchive([["0.11.502-390x844.json", only]], ["--viewport=390x844"]);
  assert.equal(status, 0, out);
  assert.match(out, /首次归档/, out);
});

test("场景集不一致（缺场景）时不算通过：退出码 1，并点名缺了哪些场景（0.11.507）", () => {
  // 缺陷原型：临时探针把同版本归档覆盖成 2 个场景，下一版拿 6 个场景去比，
  // 缺的 4 个场景只印一句「A 里没有这个场景」就 continue，汇总仍是 0 变化、退出码 0 —— 假绿。
  const partial = dump({
    tabs: [{ path: "#a", key: "a", label: "甲", top: 1, left: 1 }],
    scene: "hud"
  });
  const full = dump({
    tabs: [{ path: "#a", key: "a", label: "甲", top: 1, left: 1 }],
    scene: "hud"
  });
  full.scenes.push({ scene: "shop", stops: 0, unique: 0, overlay: "none", domCount: 0, tabs: [], missed: [] });
  const { status, out } = run(partial, full);
  assert.equal(status, 1, out);
  assert.match(out, /场景集不一致/, out);
  assert.match(out, /B 独有 1 个：shop/, out);
  assert.match(out, /不算通过/, out);
});

test("两边场景集完全相同（正常发布形态）时不受新判据影响", () => {
  const a = dump({ tabs: [{ path: "#a", key: "a", label: "甲", top: 1, left: 1 }] });
  const b = dump({ tabs: [{ path: "#a", key: "a", label: "甲", top: 1, left: 1 }] });
  const { status, out } = run(a, b);
  assert.equal(status, 0, out);
  assert.equal(/场景集不一致/.test(out), false, out);
});

test("新鲜度守卫：最新归档不是当前 VERSION 时判不通过，不再静默拿旧版本互比（0.11.507）", () => {
  // 实测踩坑：归档淘汰把刚写的 0.11.507 四份归档删了，门禁 diff 仍拿 0.11.505 vs 0.11.504 报 PASS。
  const base = dump({ viewport: "320x480", tabs: [{ path: "#a", key: "a", label: "甲", top: 1, left: 1 }] });
  const { status, out } = runArchive(
    [
      ["0.11.505-320x480.json", base],
      ["0.11.504-320x480.json", base]
    ],
    ["--viewport=320x480"],
    "0.11.507"
  );
  assert.equal(status, 1, out);
  assert.match(out, /最新归档是 0\.11\.505/, out);
  assert.match(out, /当前 VERSION 是 0\.11\.507/, out);
  assert.match(out, /判不通过/, out);
});

test("新鲜度守卫：当前版本归档已落盘时正常比最新两份", () => {
  const base = dump({ viewport: "320x480", tabs: [{ path: "#a", key: "a", label: "甲", top: 1, left: 1 }] });
  const { status, out } = runArchive(
    [
      ["0.11.507-320x480.json", base],
      ["0.11.505-320x480.json", base]
    ],
    ["--viewport=320x480"],
    "0.11.507"
  );
  assert.equal(status, 0, out);
  assert.match(out, /0\.11\.507-320x480\.json/, out);
  assert.match(out, /0\.11\.505-320x480\.json/, out);
});

test("新鲜度守卫：当前版本在该视口一份归档都没有时判不通过（不是「首次归档」放行）", () => {
  const base = dump({ viewport: "1280x800", tabs: [{ path: "#a", key: "a", label: "甲", top: 1, left: 1 }] });
  const { status, out } = runArchive(
    [["0.11.507-1280x800.json", base]],
    ["--viewport=320x480"],
    "0.11.507"
  );
  assert.equal(status, 1, out);
  assert.match(out, /还没有任何 320x480 归档/, out);
  assert.match(out, /判不通过/, out);
});

test("首次归档（当前版本只有一份）仍然放行", () => {
  const only = dump({ viewport: "320x480", tabs: [{ path: "#a", key: "a", label: "甲", top: 1, left: 1 }] });
  const { status, out } = runArchive([["0.11.507-320x480.json", only]], ["--viewport=320x480"], "0.11.507");
  assert.equal(status, 0, out);
  assert.match(out, /首次归档/, out);
});

// 0.11.510：汇总行要知道「比的哪两份」。自动选档时必打 `BASELINE 旧 → 新`（首档 `BASELINE 首档`），
// 显式传两份非归档命名的文件时不乱打（别把 focus-release-320x480.json 认成版本 focus-release）。
test("自动选档：打印 BASELINE 旧版 → 新版（0.11.510）", () => {
  const base = dump({ viewport: "320x480", tabs: [{ path: "#a", key: "a", label: "甲", top: 1, left: 1 }] });
  const { status, out } = runArchive(
    [
      ["0.11.509-320x480.json", base],
      ["0.11.508-320x480.json", base]
    ],
    ["--viewport=320x480"],
    "0.11.509"
  );
  assert.equal(status, 0, out);
  assert.match(out, /^BASELINE 0\.11\.508 → 0\.11\.509$/m, out);
});

test("首次归档：打印 BASELINE 首档（0.11.510）", () => {
  const only = dump({ viewport: "320x480", tabs: [{ path: "#a", key: "a", label: "甲", top: 1, left: 1 }] });
  const { status, out } = runArchive([["0.11.509-320x480.json", only]], ["--viewport=320x480"], "0.11.509");
  assert.equal(status, 0, out);
  assert.match(out, /^BASELINE 首档$/m, out);
});

test("显式传两份文件：文件名不是版本号时不得编造 BASELINE 行（0.11.510）", () => {
  const a = dump({ tabs: [{ path: "#a", key: "a", label: "甲", top: 1, left: 1 }] });
  const { status, out } = run(a, a);
  assert.equal(status, 0, out);
  assert.equal(/BASELINE/.test(out), false, out);
  // 临时 dump 名（focus-release-320x480.json）里的 focus-release 也不能被当成版本号
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dumpprobe-"));
  const fa = path.join(dir, "focus-release-320x480.json");
  const fb = path.join(dir, "0.11.509-320x480.json");
  fs.writeFileSync(fa, JSON.stringify(a));
  fs.writeFileSync(fb, JSON.stringify(a));
  try {
    const out2 = execFileSync(process.execPath, [TOOL, fa, fb], { encoding: "utf8" });
    assert.equal(/BASELINE/.test(out2), false, out2);
  } catch (error) {
    assert.fail(error.stdout || error.message);
  }
});
