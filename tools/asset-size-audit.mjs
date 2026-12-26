#!/usr/bin/env node
// 0.11.368：素材尺寸审计——把「CSS 实际画多大」与「素材文件多大」摆到一张表上。
//
// 为什么需要它（真实教训，两轮都是人工 grep 才找到浪费）：
//   - 0.11.366：13 张 `equip-*.webp` 是 256×256，但 `.equipment-slot .slot-icon` 只画 44px（2x 屏 88）。
//   - 0.11.367：`boss-<名>.webp` 12 张是 1024×1024（1.93MB），唯一引用 `.boss-portrait{width:44px}`，23 倍冗余。
// 两次排查都是「按体积排序 → grep 引用 → 翻 CSS」，重复劳动。本工具把这套动作固定成一条命令。
//
// 判据（唯一的规则）：**素材长边 ≤ 显示长边 × 2 × 余量**。
//   显示尺寸来源分两类：
//     1) `<img>` 类素材：从 `game/*.css` 里带 `object-fit` 的规则取 width/height（图片专用规则），
//        配不上的允许在 RULES 里手写显示尺寸（比自动解析更可靠，改了 CSS 会红）。
//     2) canvas 绘制类（地图/章节/深层底图）：按画布 CSS 尺寸算，桌面取 DESKTOP_CANVAS、手机取 MOBILE_CANVAS。
//
// 用法：
//   node tools/asset-size-audit.mjs            # 人类可读表
//   node tools/asset-size-audit.mjs --json     # 机器可读
//   node tools/asset-size-audit.mjs --verbose  # 连「OK」的族也逐张列出
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ASSETS = path.join(ROOT, "game", "assets");

// 画布 CSS 尺寸（`#gameCanvas` 是 width:100%，随布局走；这两个数是实测的桌面/手机典型值）。
const DESKTOP_CANVAS = { w: 1046, h: 603 };
// 全屏页背景按桌面视口算（`background-size:cover`，`dpr` 对 CSS 背景采样无收益）
const DESKTOP_VIEWPORT = { w: 1440, h: 900 };
const MOBILE_CANVAS = { w: 372, h: 433 };

// 族规则：glob 选文件 + 显示尺寸来源 + 上限余量倍数。
// `display` 可以是 {img: "选择器关键词"}（从 CSS 自动取）或 {canvas: "desktop"|"mobile"}。
// 上限公式：`显示长边 × dpr 余量 × slack`
//   dpr=2：`<img>` 素材要在高 DPI 屏上清晰，素材长边得是 CSS 的 2 倍；
//   dpr=1：画布素材——`render.js` 里写死 `dpr = Math.min(devicePixelRatio, 1)`，画布就是 1x 像素，
//          超采样没有收益，只留裁切余量（slack）。
//   slack 是「允许的额外余量」：图片类给 1.1~2.2（怕将来放大 UI），画布类给 1.25（cover 裁切）。
const RULES = [
  { family: "boss 情报头像", glob: /^boss-(?!full-).*\.webp$/, display: { img: "boss-portrait" }, dpr: 2, slack: 2.2 },
  {
    family: "图标",
    glob: /^(skill|status|equip|goods|panel|prop|currency|btn)-.*\.webp$/,
    display: { img: "slot-icon", fallback: { w: 44, h: 44 } },
    dpr: 2,
    slack: 1.45
  },
  { family: "职业立绘", glob: /^hero-.*\.webp$/, display: { fixed: { w: 180, h: 176 } }, dpr: 2, slack: 1.1 },
  { family: "地图底图", glob: /^map-c\d\d-\d\d\.webp$/, display: { canvas: "desktop" }, dpr: 1, slack: 1.25 },
  { family: "章节氛围图", glob: /^chapter-\d+\.webp$/, display: { canvas: "desktop" }, dpr: 1, slack: 1.25 },
  { family: "深层底图", glob: /^abyss-bg-\d+\.webp$/, display: { canvas: "desktop" }, dpr: 1, slack: 1.25 },
  { family: "页背景(cover)", glob: /^bg-.*\.webp$/, display: { viewport: "desktop" }, dpr: 1, slack: 1.35 },
  { family: "特效贴图", glob: /^fx-.*\.webp$/, display: { canvas: "world" }, dpr: 1, slack: 1.0 },
  { family: "首领立绘帧", glob: /^boss-full-.*\.webp$/, display: { canvas: "world" }, dpr: 1, slack: 1.0 },
  { family: "怪物立绘帧", glob: /^monster-full-.*\.webp$/, display: { canvas: "world" }, dpr: 1, slack: 1.0 },
  { family: "玩家立绘帧", glob: /^player-.*\.webp$/, display: { canvas: "world" }, dpr: 1, slack: 1.0 }
];

const args = process.argv.slice(2);
const asJson = args.includes("--json");
const verbose = args.includes("--verbose");

// ---- 1. 从 CSS 里抽「带 object-fit 的图片规则」的 width/height ----
function readCss() {
  const files = ["game/game.css", "game/game-deferred.css", "game/index.html"];
  let text = "";
  for (const rel of files) {
    const full = path.join(ROOT, rel);
    if (existsSync(full)) text += `\n/* ${rel} */\n${readFileSync(full, "utf8")}`;
  }
  return text;
}

/** 返回 [{ selectors: string, width: number, height: number }]，只收「图片专用」规则（含 object-fit 或 object-position）。 */
function parseImgRules(css) {
  const out = [];
  const ruleRe = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = ruleRe.exec(css))) {
    const sel = m[1].trim();
    const body = m[2];
    if (!/object-(fit|position)/.test(body)) continue;
    const w = Number(body.match(/(?:^|;)\s*width:\s*(\d+(?:\.\d+)?)px/)?.at(1));
    const h = Number(body.match(/(?:^|;)\s*height:\s*(\d+(?:\.\d+)?)px/)?.at(1));
    if (!Number.isFinite(w) && !Number.isFinite(h)) continue;
    out.push({ selectors: sel, width: Number.isFinite(w) ? w : 0, height: Number.isFinite(h) ? h : 0 });
  }
  return out;
}

/** 在规则表里找含关键词的选择器，返回 {w,h}（取该关键词下最大的宽/高，宁可保守）。 */
function lookupImg(rules, keyword) {
  let w = 0;
  let h = 0;
  for (const r of rules) {
    if (!r.selectors.toLowerCase().includes(keyword.toLowerCase())) continue;
    w = Math.max(w, r.width);
    h = Math.max(h, r.height);
  }
  return w || h ? { w, h } : null;
}

// ---- 2. 读素材：尺寸 + 体积（只读 WEBP 头里的画布尺寸，不依赖图像库）----
function webpSize(buf) {
  // VP8X / VP8L / VP8 三种头
  const fourcc = buf.toString("ascii", 12, 16);
  if (fourcc === "VP8X") {
    return { w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3) };
  }
  if (fourcc === "VP8L") {
    const bits = buf.readUInt32LE(21);
    return { w: (bits & 0x3fff) + 1, h: ((bits >> 14) & 0x3fff) + 1 };
  }
  if (fourcc === "VP8 ") {
    return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
  }
  return null;
}

const files = readdirSync(ASSETS).filter((f) => /\.(webp|png)$/i.test(f));
const rules = parseImgRules(readCss());

const groups = new Map();
const unmatched = [];
for (const file of files) {
  const rule = RULES.find((r) => r.glob.test(file));
  if (!rule) {
    unmatched.push(file);
    continue;
  }
  const full = path.join(ASSETS, file);
  const buf = readFileSync(full);
  const size = file.endsWith(".webp") ? webpSize(buf) : null;
  const bytes = statSync(full).size;
  if (!groups.has(rule.family)) groups.set(rule.family, { rule, items: [] });
  groups.get(rule.family).items.push({ file, bytes, w: size?.w || 0, h: size?.h || 0 });
}

// ---- 3. 逐族判定 ----
const rows = [];
for (const [family, { rule, items }] of groups) {
  const counts = items.length;
  const bytes = items.reduce((sum, it) => sum + it.bytes, 0);
  const maxW = Math.max(...items.map((it) => it.w || 0));
  const maxH = Math.max(...items.map((it) => it.h || 0));
  let display = null;
  let displaySource = "";
  if (rule.display.img) {
    const hit = lookupImg(rules, rule.display.img);
    // CSS 里是 `width:100%`（相对格子）时解析不出 px，用规则里的兜底显示尺寸（实测值）
    display = hit || rule.display.fallback || null;
    displaySource = hit ? `CSS .${rule.display.img}` : `实测兜底 .${rule.display.img}`;
  } else if (rule.display.fixed) {
    display = rule.display.fixed;
    displaySource = "实测固定尺寸";
  } else if (rule.display.canvas === "desktop") {
    display = { ...DESKTOP_CANVAS };
    displaySource = "画布(桌面实测)";
  } else if (rule.display.viewport === "desktop") {
    display = { ...DESKTOP_VIEWPORT };
    displaySource = "桌面视口(cover)";
  } else if (rule.display.canvas === "mobile") {
    display = { ...MOBILE_CANVAS };
    displaySource = "画布(手机实测)";
  } else if (rule.display.canvas === "world") {
    // 世界实体：按绘制尺寸算，用「素材本来就是这个尺寸」的约定，不判浪费（slack 1.0 恒 OK）
    display = null;
  }
  let verdict = "UNKNOWN";
  let limit = 0;
  if (!display) {
    verdict = rule.display.canvas === "world" ? "OK(实体尺寸)" : "NO-DISPLAY";
  } else {
    limit = Math.round(Math.max(display.w, display.h) * rule.dpr * rule.slack);
    verdict = maxW <= limit ? "OK" : "WASTE";
  }
  rows.push({
    family,
    counts,
    kb: Math.round(bytes / 1024),
    size: counts ? `${maxW}×${maxH}` : "-",
    display: display ? `${display.w}×${display.h}` : "-",
    displaySource,
    limit,
    verdict
  });
}

// 浪费估算：按面积比近似「多出来的像素占比 × 体积」（上限按 limit 长边同比例缩）
const wasteKb = rows.filter((r) => r.verdict === "WASTE").reduce((sum, r) => sum + Math.round(r.kb * (1 - 1 / 4)), 0); // 保守：至少省 75% 面积

if (asJson) {
  console.log(JSON.stringify({ rows, unmatched, wasteKb }, null, 2));
} else {
  const pad = (s, n) => String(s).padEnd(n, " ");
  console.log("[asset-size] 族                       张数   体积     素材长边     显示尺寸       上限   判定");
  for (const r of rows.sort((a, b) => b.kb - a.kb)) {
    console.log(
      `  ${pad(r.family, 22)} ${pad(r.counts, 6)} ${pad(`${r.kb}KB`, 9)} ${pad(r.size, 12)} ${pad(r.display, 14)} ${pad(r.limit || "-", 6)} ${r.verdict}  ${r.displaySource}`
    );
  }
  const waste = rows.filter((r) => r.verdict === "WASTE");
  if (waste.length) {
    console.log(`[asset-size] 判定 WASTE 的族：${waste.map((r) => r.family).join(" / ")}（粗估可省 ≥ ${wasteKb}KB）`);
    console.log(`[asset-size] 修法：python3 tools/shrink-icons.py --family <icons|portraits> --apply（新族需在工具里加规则）`);
  } else {
    console.log("[asset-size] 所有已分类素材族都 ≤ 显示尺寸上限");
  }
  if (unmatched.length) {
    console.log(`[asset-size] 未分类文件 ${unmatched.length} 个：${unmatched.slice(0, 8).join(" ")}${unmatched.length > 8 ? " …" : ""}`);
  }
  if (verbose) {
    for (const [family, { items }] of groups) {
      console.log(`\n-- ${family}`);
      for (const it of items.sort((a, b) => b.bytes - a.bytes).slice(0, 12)) {
        console.log(`   ${it.file}  ${it.w}×${it.h}  ${Math.round(it.bytes / 1024)}KB`);
      }
    }
  }
}
