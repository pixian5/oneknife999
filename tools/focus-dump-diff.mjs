#!/usr/bin/env node
// 0.11.500：两份 `qa:order --dump` 清单的跨版本比对。
// 由来：0.11.496 之前「qa:focus 120 站 vs qa:order 121 站」这种差异查了两轮才定位（两套口径）。
// 当时 dump 只落在 .tmp-logs/（gitignore），跨版本只能靠人翻。现在 dump 会归档到
// dist/focus-dump/<版本>-<视口>.json，这个脚本把「新增站 / 消失站 / 位移站 / 漏站变化」直接打出来。
//
// 用法：
//   node tools/focus-dump-diff.mjs <a.json> <b.json>
//   node tools/focus-dump-diff.mjs            # 自动取 dist/focus-dump 里同一视口最新的两份
//   node tools/focus-dump-diff.mjs --viewport=320x480   # 指定视口取最新两份（0.11.502：多档门禁按视口比）
//   npm run qa:dump:diff
//
// 0.11.510：自动选档比对时多打一行 `BASELINE <旧> → <新>`（如 `BASELINE 0.11.508 → 0.11.509`），
// 首次归档打 `BASELINE 首档`；显式传两份文件或文件名不是「纯数字版本-视口」时不打这一行。
// 由来：门禁汇总行只印 `1280x800 PASS`，一眼看不出比的是哪两份归档（0.11.507 就出现过「比的是旧档还报绿」）；
// 现在发布门禁脚本把这一行解析进汇总（`1280x800 PASS（0.11.508→0.11.509）`）与收据 `baselines`。
//
// 0.11.507：场景集必须两边一致，缺场景的比对不算通过。
// 由来：临时探针（如 `--scene=hud,pause --dump=…`）会把同版本的归档覆盖成只含 2 个场景的小清单；
// 下一版拿完整 14 场景去比时，缺的 12 个场景只会打印一句「A 里没有这个场景」就 continue，
// 汇总仍是「DIFF 新增 0 / 消失 0」、退出码 0 —— 假绿。实测：2 场景 vs 6 场景照样 rc=0。
import fs from "node:fs";
import path from "node:path";

const ARCHIVE = path.join("dist", "focus-dump");
const MOVE_THRESHOLD = 4; // 同一站位移超过 4px 才算「挪了」（亚像素/圆角取整抖动不算）

function loadDump(file) {
  const payload = JSON.parse(fs.readFileSync(file, "utf8"));
  const byScene = new Map();
  for (const scene of payload.scenes || []) {
    const tabs = new Map();
    // 0.11.501：站点身份用「path + label」而不是 key。
    // key 里的 `~N` 是兄弟序号，编号规则一变（0.11.500 就从「按候选顺序」改成「结构顺位」），
    // 同一棵树会整批对不上：实测 0.11.500 → 0.11.501 报「消失 66 / 新增 26」，全是编号位移，不是真消失。
    // path + label 与编号无关，改的是「哪一站」而不是「第几号」。
    for (const tab of scene.tabs || []) {
      const id = `${tab.path || ""}|${tab.label || ""}`;
      tabs.set(id, { ...tab, id });
    }
    byScene.set(scene.scene, { tabs, missed: new Set(scene.missed || []) });
  }
  return { payload, byScene, file };
}

// 0.11.502：指定视口时按视口取最新两份；该视口不足两份（首次归档）返回 null，让调用方按「跳过」处理，
// 而不是当成环境错误 —— 多档门禁里新加一档必然先只有一份。
function pickLatestPair(wantedViewport = "") {
  if (!fs.existsSync(ARCHIVE)) {
    throw new Error(`没有 ${ARCHIVE}/ 归档。先跑一次：npm run qa:order:dump`);
  }
  // 0.11.507：排序从「只看 mtime」改成「先版本号（数值比较）再 mtime」。
  // 实测同一毫秒写出的两份归档 mtime 相同、排序不确定，会把旧版本当成 B（最新）；
  // 版本号在文件名里本来就有且唯一，按它排才可复现。
  const files = fs
    .readdirSync(ARCHIVE)
    .filter((name) => name.endsWith(".json"))
    .map((name) => ({ name, at: fs.statSync(path.join(ARCHIVE, name)).mtimeMs }))
    .sort((a, b) => cmpVersion(versionOfArchive(b.name), versionOfArchive(a.name)) || b.at - a.at);
  // 指定视口时不按「全目录不足两份」判死：某个视口可能刚加进多档门禁，本来就只有一份。
  if (files.length < 2 && !wantedViewport) throw new Error(`${ARCHIVE}/ 里不足两份清单（现有 ${files.length} 份）`);
  // 同一视口取最新的两份，避免拿桌面档跟小屏档比
  const viewOf = (name) => (name.match(/(\d+x\d+)\.json$/) || [])[1] || "?";
  const viewport = wantedViewport || viewOf(files[0].name);
  const same = files.filter((item) => viewOf(item.name) === viewport).slice(0, 2);
  // 0.11.507：新鲜度守卫。归档淘汰曾经把「刚写进来的当前版本归档」删掉（钉住份数挤占最近名额），
  // 门禁 diff 于是静默拿两个旧版本互比还报 PASS。自动挑选时要求最新一份归档的版本号 == VERSION。
  const current = readCurrentVersion();
  const newest = same[0];
  if (current && !newest) {
    return { viewport, missing: { current } };
  }
  if (current && newest && versionOfArchive(newest.name) !== current) {
    return { viewport, stale: { newest: versionOfArchive(newest.name), file: newest.name, current } };
  }
  if (same.length < 2) {
    if (wantedViewport) return { viewport, firstArchive: same.length };
    throw new Error(`${ARCHIVE}/ 里视口 ${viewport} 只有一份清单`);
  }
  return { a: path.join(ARCHIVE, same[1].name), b: path.join(ARCHIVE, same[0].name) };
}

function versionOfArchive(name) {
  return (name.match(/^(.+?)-\d+x\d+\.json$/) || [])[1] || "";
}

// 0.11.510：只有「纯数字点分版本」（0.11.508 / 1.0 这种）才算版本号，
// 统一把 `.tmp-logs/focus-release-320x480.json` 这种临时 dump 错认成版本 `focus-release`。
function isVersionString(value) {
  return /^\d+(\.\d+)*$/.test(String(value || ""));
}

// 版本号按数值段比较（0.11.10 > 0.11.9，不能按字符串比）；解析不出数字的段按 0
function cmpVersion(a, b) {
  const pa = String(a || "")
    .split(".")
    .map((seg) => Number(seg) || 0);
  const pb = String(b || "")
    .split(".")
    .map((seg) => Number(seg) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return 0;
}

function readCurrentVersion() {
  try {
    return fs.readFileSync("VERSION", "utf8").trim();
  } catch (error) {
    return ""; // 临时目录/单测里没有 VERSION：不启用新鲜度守卫
  }
}

function main() {
  const argv = process.argv.slice(2).filter((arg) => !arg.startsWith("--"));
  const viewportArg = (process.argv.find((arg) => arg.startsWith("--viewport=")) || "").slice("--viewport=".length);
  const pair = argv.length >= 2 ? { a: argv[0], b: argv[1] } : pickLatestPair(viewportArg);
  if (pair && pair.stale) {
    process.stdout.write(
      `!! 最新归档是 ${pair.stale.newest}（${pair.stale.file}），当前 VERSION 是 ${pair.stale.current} —— ` +
        `本次门禁的归档没有落盘（被归档淘汰挤掉？），这次比对不算新鲜，判不通过\n`
    );
    process.exit(1);
  }
  if (pair && pair.missing) {
    process.stdout.write(`!! 当前版本 ${pair.missing.current} 在 ${ARCHIVE}/ 里还没有任何 ${pair.viewport} 归档 —— 无从比对，判不通过\n`);
    process.exit(1);
  }
  if (pair && pair.firstArchive !== undefined) {
    process.stdout.write(`[diff] ${pair.viewport} 只有 ${pair.firstArchive} 份归档（首次归档），跳过跨版本比对\nBASELINE 首档\n`);
    process.exit(0);
  }
  const A = loadDump(pair.a);
  const B = loadDump(pair.b);
  // 0.11.507：两边的场景集必须一致；缺的场景根本没比过，不能算通过
  const sceneOnlyA = [...A.byScene.keys()].filter((name) => !B.byScene.has(name));
  const sceneOnlyB = [...B.byScene.keys()].filter((name) => !A.byScene.has(name));
  const incomparable = sceneOnlyA.length > 0 || sceneOnlyB.length > 0;

  const lines = [];
  let added = 0;
  let removed = 0;
  let moved = 0;
  let missedDelta = 0;

  lines.push(`[视口 ${A.payload.viewport || "?"}]`);
  lines.push(`A ${A.file}（${A.payload.viewport || "?"} · ${A.payload.stops} 站）`);
  lines.push(`B ${B.file}（${B.payload.viewport || "?"} · ${B.payload.stops} 站）`);
  // 0.11.510：两份归档文件名都是「版本-视口.json」时，明确打出比的哪两个版本，供门禁脚本解析进汇总/收据
  const verA = versionOfArchive(path.basename(A.file));
  const verB = versionOfArchive(path.basename(B.file));
  if (isVersionString(verA) && isVersionString(verB)) {
    lines.push(`BASELINE ${verA} → ${verB}`);
  }
  if ((A.payload.viewport || "") !== (B.payload.viewport || "")) {
    lines.push(`!! 视口不同（${A.payload.viewport} vs ${B.payload.viewport}），站点数差异多半只是布局变化`);
  }
  if (incomparable) {
    lines.push(
      `!! 场景集不一致（A ${A.byScene.size} 场景 / B ${B.byScene.size} 场景）` +
        `${sceneOnlyA.length ? ` · A 独有 ${sceneOnlyA.length} 个：${sceneOnlyA.join(",")}` : ""}` +
        `${sceneOnlyB.length ? ` · B 独有 ${sceneOnlyB.length} 个：${sceneOnlyB.join(",")}` : ""}` +
        ` —— 缺的场景没有被比对，不算通过`
    );
  }
  const scenes = new Set([...A.byScene.keys(), ...B.byScene.keys()]);
  for (const scene of scenes) {
    const a = A.byScene.get(scene);
    const b = B.byScene.get(scene);
    if (!a || !b) {
      lines.push(`\n[${scene}] ${a ? "B 里没有这个场景" : "A 里没有这个场景"}`);
      continue;
    }
    const adds = [...b.tabs.keys()].filter((key) => !a.tabs.has(key));
    const rems = [...a.tabs.keys()].filter((key) => !b.tabs.has(key));
    const moves = [];
    for (const [key, tabB] of b.tabs) {
      const tabA = a.tabs.get(key);
      if (!tabA) continue;
      const dy = Math.abs((tabB.top || 0) - (tabA.top || 0));
      const dx = Math.abs((tabB.left || 0) - (tabA.left || 0));
      if (dy > MOVE_THRESHOLD || dx > MOVE_THRESHOLD) {
        moves.push(
          `${tabB.path}「${(tabB.label || "").trim()}」：(${tabA.left},${tabA.top}) → (${tabB.left},${tabB.top}) 位移 ${Math.max(dx, dy)}px`
        );
      }
    }
    const missedAdds = [...b.missed].filter((key) => !a.missed.has(key));
    const missedRems = [...a.missed].filter((key) => !b.missed.has(key));
    if (!adds.length && !rems.length && !moves.length && !missedAdds.length && !missedRems.length) continue;
    lines.push(`\n[${scene}] A ${a.tabs.size} 站 → B ${b.tabs.size} 站`);
    const show = (tab) => `${tab.path}「${(tab.label || "").trim()}」`;
    for (const key of adds) lines.push(`  + 新增站 ${show(b.tabs.get(key))}`);
    for (const key of rems) lines.push(`  - 消失站 ${show(a.tabs.get(key))}`);
    for (const move of moves) lines.push(`  ~ 位移 ${move}`);
    for (const key of missedAdds) lines.push(`  ! 新增漏站 ${key}`);
    for (const key of missedRems) lines.push(`  ! 修复漏站 ${key}`);
    added += adds.length;
    removed += rems.length;
    moved += moves.length;
    missedDelta += missedAdds.length - missedRems.length;
  }

  lines.push(
    `\nDIFF 新增 ${added} / 消失 ${removed} / 位移 ${moved} / 漏站变化 ${missedDelta === 0 ? "0" : `${missedDelta > 0 ? "+" : ""}${missedDelta}`}` +
      (incomparable ? ` · 场景集不一致（未比对 ${sceneOnlyA.length + sceneOnlyB.length} 个场景，不算通过）` : "")
  );
  process.stdout.write(`${lines.join("\n")}\n`);
  // 有消失站 / 新增漏站 / 场景集不一致时返回 1，便于挂到脚本里当守卫
  process.exit(removed > 0 || missedDelta > 0 || incomparable ? 1 : 0);
}

try {
  main();
} catch (error) {
  process.stderr.write(`${error?.message || error}\n`);
  process.exit(2);
}
