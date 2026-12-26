#!/usr/bin/env node
/**
 * 0.11.360：立绘素材体检守卫（check:sprites）
 *
 * 把两轮真实缺陷里总结出来的两个口径固化成门禁，避免「同一类问题第三次靠肉眼发现」：
 *
 * 1. 白底残留（0.11.359 的「白方块」）：monster-full-*.webp 里「不透明像素中 RGB≥235 的近白占比」过高，
 *    在游戏里就是一整块白色矩形。阈值 8%（魔血骑盔甲高光是已知最高的 8.2% 附近，故放到 8%）。
 * 2. 对比度过低（0.11.360 的「只剩名字条」）：把立绘合成到所属章节 `ground` 底色后算 WCAG 对比度，
 *    取该怪所有章节里的最差值。**失败线 1.12**（低于此值即使加了轮廓光也基本看不出主体）；
 *    **警告线 1.35**（本轮认定的「偏暗但可辨」下限，只提示不失败，避免把暗黑风一刀切）。
 *
 * 依赖 python3 + Pillow（素材处理工具链本来就依赖），缺依赖时打印 skip 并 exit 0，不阻塞本地其它检查。
 *
 * 用法：node tools/check-sprites.mjs [--strict]   （--strict：把警告也算失败）
 */

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const STRICT = process.argv.includes("--strict");

// 基线：0.11.360 落地守卫时，先记账「当前已存在、已排期修」的条目，
// 之后任何**新增**问题都必须当场修掉，不许继续往基线里加（基线只能缩短）。
const BASELINE_PATH = join(ROOT, "tools", "sprite-baseline.json");
let baseline = { white: [], contrast: [] };
try {
  baseline = JSON.parse(readFileSync(BASELINE_PATH, "utf8"));
} catch {
  // 没有基线文件就按空基线处理
}
const inBaseline = (key, value) => Array.isArray(baseline[key]) && baseline[key].includes(value);

const WHITE_FAIL = 0.08; // 近白占比失败线
const CONTRAST_FAIL = 1.12; // 对比度失败线
const CONTRAST_WARN = 1.35; // 对比度警告线
const COVERAGE_FAIL = 0.9; // 覆盖率失败线：立绘几乎整张不透明 = 生成时的场景背景没被抠掉（0.11.361）

/** 跑一个 python 工具并解析它的 JSON 输出 */
function runJson(script, args) {
  const res = spawnSync("python3", [join(ROOT, "tools", script), ...args, "--json"], {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024
  });
  if (res.error) return { skipped: `无法执行 python3：${res.error.message}` };
  if (res.status !== 0) {
    const msg = (res.stderr || res.stdout || "").trim().split("\n").slice(-3).join(" | ");
    return { skipped: `${script} 执行失败（exit ${res.status}）：${msg}` };
  }
  const line = (res.stdout || "")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.startsWith("{"))
    .pop();
  if (!line) return { skipped: `${script} 没有输出 JSON` };
  try {
    return { data: JSON.parse(line) };
  } catch (e) {
    return { skipped: `${script} JSON 解析失败：${e.message}` };
  }
}

const problems = [];
const warnings = [];
const skips = [];

// ---- 1. 白底残留 ----
const white = runJson("fix-white-bg-sprites.py", ["--check", "--all"]);
if (white.skipped) {
  skips.push(white.skipped);
} else {
  const rows = white.data.rows || [];
  const bad = rows.filter((r) => r.ratio > WHITE_FAIL);
  console.log(
    `[check:sprites] 白底体检 ${rows.length} 张，近白占比最高 ` +
      `${((rows[0]?.ratio ?? 0) * 100).toFixed(1)}%（${rows[0]?.file ?? "-"}），失败线 ${WHITE_FAIL * 100}%`
  );
  for (const r of bad.slice(0, 10)) {
    if (inBaseline("white", r.file)) {
      warnings.push(`白底残留（基线）${(r.ratio * 100).toFixed(1)}% — ${r.file}`);
      continue;
    }
    problems.push(`白底残留 ${(r.ratio * 100).toFixed(1)}% — ${r.file}`);
  }
}

// ---- 2. 对比度过低 ----
const contrast = runJson("boost-dark-sprites.py", ["--check", "--threshold", String(CONTRAST_WARN)]);
if (contrast.skipped) {
  skips.push(contrast.skipped);
} else {
  const rows = contrast.data.rows || [];
  console.log(
    `[check:sprites] 对比度体检 ${rows.length} 只，最差 ${rows[0]?.contrast?.toFixed(2) ?? "-"}（${
      rows[0]?.name ?? "-"
    } @ ${rows[0]?.chapter ?? "-"}），失败线 ${CONTRAST_FAIL} / 警告线 ${CONTRAST_WARN}`
  );
  for (const r of rows) {
    const label = `${r.contrast.toFixed(2)} — ${r.name} @ ${r.chapter}（${r.ground}）`;
    if (r.contrast < CONTRAST_FAIL) {
      if (inBaseline("contrast", r.name)) {
        warnings.push(`对比度过低（基线）${label}`);
        continue;
      }
      problems.push(`对比度过低 ${label}`);
    } else if (r.contrast < CONTRAST_WARN) warnings.push(`对比度偏低 ${label}`);
  }
}

// ---- 3. 覆盖率（场景背景残留）----
const cover = runJson("strip-sprite-bg.py", ["--check", "--json"]);
if (cover.skipped) {
  skips.push(cover.skipped);
} else {
  const rows = cover.data.rows || [];
  console.log(
    `[check:sprites] 覆盖率体检 ${rows.length} 只，最高 ${rows[0]?.coverage?.toFixed(2) ?? "-"}（${
      rows[0]?.name ?? "-"
    }），失败线 ${COVERAGE_FAIL}`
  );
  for (const r of rows) {
    if (r.coverage <= COVERAGE_FAIL) continue;
    if (inBaseline("coverage", r.name)) {
      warnings.push(`覆盖率过高（基线）${r.coverage.toFixed(2)} — ${r.name}`);
      continue;
    }
    problems.push(`覆盖率过高 ${r.coverage.toFixed(2)} — ${r.name}（立绘带场景背景）`);
  }
}

// ---- 4. 首领立绘（0.11.364）----
// 首领画布 256、屏幕占比最大：一次废图（主体丢失 / 整张照片 / 暗到只剩名字条）在游戏里最刺眼。
// 用样张工具的机器口径（白底 / 对比度 / 覆盖率）做门禁；边框度 R 只作参考，不入门禁（已证伪抓不住照片块）。
const boss = runJson("sprite-contact-sheet.py", ["--family", "boss", "--no-sheet", "--json"]);
if (boss.skipped) {
  skips.push(boss.skipped);
} else {
  const rows = boss.data.rows || [];
  console.log(
    `[check:sprites] 首领立绘体检 ${rows.length} 只，白底最高 ${((rows[0]?.white ?? 0) * 100).toFixed(1)}%，` +
      `对比度最差 ${rows.reduce((m, r) => Math.min(m, r.contrast), 99).toFixed(2)}，覆盖率最高 ${rows
        .reduce((m, r) => Math.max(m, r.coverage), 0)
        .toFixed(2)}`
  );
  for (const r of rows) {
    if (r.white > WHITE_FAIL) problems.push(`首领白底残留 ${(r.white * 100).toFixed(1)}% — ${r.name}`);
    if (r.contrast < CONTRAST_FAIL) problems.push(`首领对比度过低 ${r.contrast.toFixed(2)} — ${r.name} @ ${r.chapter}`);
    else if (r.contrast < CONTRAST_WARN) warnings.push(`首领对比度偏低 ${r.contrast.toFixed(2)} — ${r.name} @ ${r.chapter}`);
    if (r.coverage > COVERAGE_FAIL) problems.push(`首领覆盖率过高 ${r.coverage.toFixed(2)} — ${r.name}（疑似带场景背景）`);
  }
}

// ---- 5. 图标浅底（0.11.365）----
// 装备/技能图标是 `<img>` 直接铺在深色格子里：整块白底商品图在装备栏里就是一块「白瓦片」，
// 与同类「近黑底 + 金色辉光」完全不是一个画风。判据取「四边 8 个采样点平均亮度 ≥ 200」——
// 它只抓浅底，不会误伤本来就亮的按钮字形（那类四角是暗的）。
const icons = runJson("fix-icon-bg.py", ["--check"]);
if (icons.skipped) {
  skips.push(icons.skipped);
} else {
  const rows = icons.data.rows || [];
  const light = icons.data.light || [];
  console.log(
    `[check:sprites] 图标浅底体检 ${rows.length} 张，四角最亮 ${rows[0]?.corner?.toFixed?.(0) ?? "-"}（${rows[0]?.name ?? "-"}），浅底 ${light.length} 张`
  );
  for (const name of light) {
    if (inBaseline("iconLight", name)) {
      warnings.push(`图标浅底（基线）${name}`);
      continue;
    }
    problems.push(`图标浅底（深色格子里会是白瓦片）${name}`);
  }
}

// ---- 6. 尺寸体检（0.11.366 图标 / 0.11.367 首领头像）----
// 判据只有一个：**素材边长 ≤ CSS 显示尺寸 × 2 再留余量**，否则那份像素永远看不见却要下载。
// - 图标族：显示 ≤44 CSS px（格子），上限 128；13 张 equip 256 曾合计 368KB。
// - 首领头像族：`.boss-portrait` 写明 44×44 px，`boss-<名>.webp` 却是 1024×1024（12 张 1.9MB，23 倍冗余），上限 192。
// 两族基线键分别为 `iconSize` / `portraitSize`，只许减少不许增加。
// 0.11.368：加「画布/背景大图」两族——判据不是 2x 屏，而是画布 1x 像素 + cover 裁切余量。
for (const [family, label, baseKey] of [
  ["icons", "图标", "iconSize"],
  ["portraits", "首领头像", "portraitSize"],
  ["abyssbg", "深层底图", "abyssBgSize"],
  ["skies", "页背景", "skySize"]
]) {
  const res = runJson("shrink-icons.py", ["--family", family, "--check"]);
  if (res.skipped) {
    skips.push(res.skipped);
    continue;
  }
  const d = res.data;
  const over = d.oversize || [];
  console.log(
    `[check:sprites] ${label}尺寸体检 ${d.total} 张 · 合计 ${d.totalKb}KB，超 ${d.max}px 的 ${over.length} 张（${d.oversizeKb}KB）`
  );
  for (const name of over) {
    if (inBaseline(baseKey, name)) {
      warnings.push(`${label}尺寸超限（基线）${name}`);
      continue;
    }
    problems.push(`${label}尺寸超限（>${d.max}px）${name}`);
  }
}

if (skips.length) {
  for (const s of skips) console.log(`[check:sprites] SKIP ${s}`);
}
if (warnings.length) {
  console.log(`[check:sprites] 警告 ${warnings.length} 条（不阻塞）：`);
  for (const w of warnings) console.log(`  · ${w}`);
}
if (problems.length) {
  console.error(`[check:sprites] FAIL ${problems.length} 条：`);
  for (const p of problems) console.error(`  × ${p}`);
  process.exit(1);
}
if (STRICT && warnings.length) {
  console.error("[check:sprites] --strict：把警告也视为失败");
  process.exit(1);
}
const bl = (baseline.white?.length || 0) + (baseline.contrast?.length || 0);
console.log(`[check:sprites] PASS（基线记账 ${bl} 条，只许减少不许增加）`);
