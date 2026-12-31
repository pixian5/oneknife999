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
  const files = fs
    .readdirSync(ARCHIVE)
    .filter((name) => name.endsWith(".json"))
    .map((name) => ({ name, at: fs.statSync(path.join(ARCHIVE, name)).mtimeMs }))
    .sort((a, b) => b.at - a.at);
  // 指定视口时不按「全目录不足两份」判死：某个视口可能刚加进多档门禁，本来就只有一份。
  if (files.length < 2 && !wantedViewport) throw new Error(`${ARCHIVE}/ 里不足两份清单（现有 ${files.length} 份）`);
  // 同一视口取最新的两份，避免拿桌面档跟小屏档比
  const viewOf = (name) => (name.match(/(\d+x\d+)\.json$/) || [])[1] || "?";
  const viewport = wantedViewport || viewOf(files[0].name);
  const same = files.filter((item) => viewOf(item.name) === viewport).slice(0, 2);
  if (same.length < 2) {
    if (wantedViewport) return { viewport, firstArchive: same.length };
    throw new Error(`${ARCHIVE}/ 里视口 ${viewport} 只有一份清单`);
  }
  return { a: path.join(ARCHIVE, same[1].name), b: path.join(ARCHIVE, same[0].name) };
}

function main() {
  const argv = process.argv.slice(2).filter((arg) => !arg.startsWith("--"));
  const viewportArg = (process.argv.find((arg) => arg.startsWith("--viewport=")) || "").slice("--viewport=".length);
  const pair = argv.length >= 2 ? { a: argv[0], b: argv[1] } : pickLatestPair(viewportArg);
  if (pair && pair.firstArchive !== undefined) {
    process.stdout.write(`[diff] ${pair.viewport} 只有 ${pair.firstArchive} 份归档（首次归档），跳过跨版本比对\n`);
    process.exit(0);
  }
  const A = loadDump(pair.a);
  const B = loadDump(pair.b);

  const lines = [];
  let added = 0;
  let removed = 0;
  let moved = 0;
  let missedDelta = 0;

  lines.push(`[视口 ${A.payload.viewport || "?"}]`);
  lines.push(`A ${A.file}（${A.payload.viewport || "?"} · ${A.payload.stops} 站）`);
  lines.push(`B ${B.file}（${B.payload.viewport || "?"} · ${B.payload.stops} 站）`);
  if ((A.payload.viewport || "") !== (B.payload.viewport || "")) {
    lines.push(`!! 视口不同（${A.payload.viewport} vs ${B.payload.viewport}），站点数差异多半只是布局变化`);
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
        moves.push(`${tabB.path}「${(tabB.label || "").trim()}」：(${tabA.left},${tabA.top}) → (${tabB.left},${tabB.top}) 位移 ${Math.max(dx, dy)}px`);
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
    `\nDIFF 新增 ${added} / 消失 ${removed} / 位移 ${moved} / 漏站变化 ${missedDelta === 0 ? "0" : `${missedDelta > 0 ? "+" : ""}${missedDelta}`}`
  );
  process.stdout.write(`${lines.join("\n")}\n`);
  // 有消失站或新增漏站时返回 1，便于挂到脚本里当守卫
  process.exit(removed > 0 || missedDelta > 0 ? 1 : 0);
}

try {
  main();
} catch (error) {
  process.stderr.write(`${error?.message || error}\n`);
  process.exit(2);
}
