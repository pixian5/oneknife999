#!/usr/bin/env node
// 0.11.465：真机文字对比度普查（WCAG AA）。
//
// 为什么做：历轮一直挂着「对比度长尾 24 处，最差 1.35」这条真实用户可感缺陷（小屏/强光下读不出字），
// 但当年的数字是人工截图量的、不可重复，所以一直不敢改。先补一个**可重复**的测量工具，再谈修。
//
// 做法（继承 2026-12-27 的经验，避免复刻当年踩过的坑）：
//   1. 藏文字用 `-webkit-text-fill-color: transparent` + `text-shadow: none`，
//      **不用 visibility:hidden**（可继承，会把 ::before/::after 画的底色一起藏掉，按钮会被误判 1.05）。
//   2. 背景不靠猜：先藏字截整页图，再在页面里把这张图 drawImage 到离屏 canvas 取像素。
//      这样半透明浮层、渐变、背后立绘/战斗画面都是**真实合成结果**，不需要读背景链。
//   3. 前景取 computed `color`，alpha<1 时先与背景合成。
//   4. 只扫当前活动层（`--scene=title|hud|shop|bestiary|settings|skills|difficulty`），浮层打开时不会把被遮住的元素收进来。
//   5. 阈值：大字（≥24px，或 ≥18.66px 且 bold）3.0，其余 4.5。
//   6. 有描边/阴影的文字（`text-shadow` 非 none 或 `-webkit-text-stroke`）单独记 WARN：
//      描边会显著改善可读性，直接按 AA 判 FAIL 会制造假失败。
//
// 用法：
//   npm run qa:contrast                        # 三个场景全跑，打印最差 12 条
//   npm run qa:contrast -- --scene=shop        # 只跑商店面板
//   npm run qa:contrast -- --json              # 只输出 CONTRAST {...} 一行
//   npm run qa:contrast -- --all               # 打印全部（默认只打最差 12 条）
//
// 退出码：0 无 AA 失败（WARN 不算）；1 有 AA 失败；2 环境不满足（本地服务没起）。
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("../tests/browser-options.cjs");
const { enterGame } = require("../tests/game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";
const JSON_ONLY = process.argv.includes("--json");
const SHOW_ALL = process.argv.includes("--all");
const SCENE_ARG = (process.argv.find((arg) => arg.startsWith("--scene=")) || "").slice("--scene=".length);
// 0.11.466：场景从 3 个扩到 7 个——浮层里的小字最多（图鉴章节、键位、难度说明），
// 只量主界面会漏掉最容易踩线的部分。每个浮层用「点标题栏按钮 → 等 modal 去掉 hidden」打开。
const MODAL_SCENES = {
  bestiary: { button: "#bestiaryBtn", modal: "#bestiaryModal" },
  settings: { button: "#settingsBtn", modal: "#settingsModal" },
  skills: { button: "#skillBtn", modal: "#skillModal" },
  difficulty: { button: "#difficultyBtn", modal: "#difficultyModal" }
};
const SCENES = SCENE_ARG
  ? SCENE_ARG.split(",")
      .map((item) => item.trim())
      .filter(Boolean)
  : ["title", "hud", "shop", ...Object.keys(MODAL_SCENES)];
const VIEWPORT = (process.env.VIEWPORT || "desktop") === "mobile" ? { width: 390, height: 844 } : { width: 1280, height: 800 };

// 商店场景要玩家站在城里（商店只认 nearTown()），坐标取自灰烬村外的 townRect（150,950,360×300）。
function makeSave() {
  const save = JSON.parse(JSON.stringify(require("../saves/mage-100-complete.json")));
  save.currentMapId = "ash_outskirts";
  save.abyssFloor = 0;
  save.difficulty = "normal";
  save.player.x = 300;
  save.player.y = 1080;
  save.player.hp = save.player.maxHp;
  return save;
}

// 页面内：藏字 → 等两帧 → 拿截图当底 → 逐元素算对比度。
// 全部逻辑放在 page 里，node 侧只负责截图与汇总（避免几十次跨进程往返）。
const MEASURE = async ({ imageBase64, imageWidth, imageHeight, dpr }) => {
  const parse = (value) => {
    const nums = String(value || "").match(/[\d.]+/g) || [];
    const [r, g, b] = nums.map(Number);
    return { r: r || 0, g: g || 0, b: b || 0, a: nums.length > 3 ? Number(nums[3]) : 1 };
  };
  const over = (top, base) => {
    const a = top.a;
    return {
      r: top.r * a + base.r * (1 - a),
      g: top.g * a + base.g * (1 - a),
      b: top.b * a + base.b * (1 - a),
      a: 1
    };
  };
  const channel = (v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const luminance = (c) => 0.2126 * channel(c.r) + 0.7152 * channel(c.g) + 0.0722 * channel(c.b);
  const ratioOf = (fg, bg) => {
    const a = luminance(fg);
    const b = luminance(bg);
    const [hi, lo] = a > b ? [a, b] : [b, a];
    return (hi + 0.05) / (lo + 0.05);
  };

  // 截图（已藏字）画到离屏 canvas，用来取真实背景像素。
  const img = new Image();
  img.src = `data:image/png;base64,${imageBase64}`;
  await img.decode();
  const shot = document.createElement("canvas");
  shot.width = img.width;
  shot.height = img.height;
  const sctx = shot.getContext("2d", { willReadFrequently: true });
  sctx.drawImage(img, 0, 0);

  // 背景取元素中心 5×5 像素的中位亮度（单点会撞到网格线/光斑）。
  const backdropAt = (cx, cy) => {
    const x = Math.round(cx * dpr);
    const y = Math.round(cy * dpr);
    if (x < 2 || y < 2 || x >= shot.width - 2 || y >= shot.height - 2) return null;
    const data = sctx.getImageData(x - 2, y - 2, 5, 5).data;
    const px = [];
    for (let i = 0; i < data.length; i += 4) px.push({ r: data[i], g: data[i + 1], b: data[i + 2], a: 1 });
    // 按 luminance 取中位（避免被单颗高光/暗边拉偏）
    px.sort((p, q) => luminance(p) - luminance(q));
    return px[Math.floor(px.length / 2)];
  };

  // 元素中心点若不在最近的可裁剪祖先的可见盒子里，说明它被 overflow 裁掉了（不可见，不该参与度量）。
  const clippedAway = (el, cx, cy) => {
    let node = el.parentElement;
    while (node && node !== document.body) {
      const style = getComputedStyle(node);
      const scrollsX = /(auto|scroll|hidden)/.test(style.overflowX);
      const scrollsY = /(auto|scroll|hidden)/.test(style.overflowY);
      if (scrollsX || scrollsY) {
        const box = node.getBoundingClientRect();
        const insideX = cx >= box.left && cx <= box.right;
        const insideY = cy >= box.top && cy <= box.bottom;
        if ((scrollsX && !insideX) || (scrollsY && !insideY)) return true;
      }
      node = node.parentElement;
    }
    return false;
  };

  const rows = [];
  const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "CANVAS", "SVG", "NOSCRIPT", "TEMPLATE"]);
  const all = Array.from(document.querySelectorAll("body *"));
  for (const el of all) {
    if (SKIP_TAGS.has(el.tagName)) continue;
    // 只收「自己直接带文字」的元素；容器（文字全在子节点里）跳过，避免同段文字被量多次。
    const own = Array.from(el.childNodes)
      .filter((node) => node.nodeType === 3)
      .map((node) => node.textContent.trim())
      .join(" ")
      .trim();
    if (!own) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden" || cs.display === "none" || Number(cs.opacity) === 0) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) continue;
    if (rect.bottom < 0 || rect.top > window.innerHeight || rect.right < 0 || rect.left > window.innerWidth) continue;
    // 0.11.465：被滚动容器裁掉的元素不算「读不清」——它的文字在屏幕上根本不可见，
    // 硬量会把容器下方别的东西（实测是手机底部技能条）当背景，量出 #eef3f4 on #56738d 这种假失败。
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    if (clippedAway(el, cx, cy)) continue;
    const bg = backdropAt(cx, cy);
    if (!bg) continue;
    let fg = parse(cs.color);
    if (fg.a < 1) fg = over(fg, bg);
    const size = parseFloat(cs.fontSize) || 14;
    const weight = Number(cs.fontWeight) || 400;
    const large = size >= 24 || (size >= 18.66 && weight >= 700);
    const ratio = Number(ratioOf(fg, bg).toFixed(2));
    const need = large ? 3 : 4.5;
    // 描边/阴影会显著改善可读性：记 WARN 不判 FAIL（避免假失败）。
    const outlined = (cs.textShadow && cs.textShadow !== "none") || (cs.webkitTextStrokeWidth && cs.webkitTextStrokeWidth !== "0px");
    const tag = el.id
      ? `#${el.id}`
      : `${el.tagName.toLowerCase()}${el.className && typeof el.className === "string" ? `.${el.className.split(/\s+/)[0]}` : ""}`;
    rows.push({
      target: tag.slice(0, 48),
      text: own.slice(0, 24),
      size,
      weight,
      ratio,
      need,
      outlined: Boolean(outlined),
      status: ratio >= need ? "PASS" : outlined ? "WARN" : "FAIL",
      fg: `#${[fg.r, fg.g, fg.b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`,
      bg: `#${[bg.r, bg.g, bg.b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`
    });
  }
  return rows;
};

async function measureScene(page, scene) {
  // 藏字（只藏填充，保留 color 供前面读）——用 !important 盖住内联样式。
  await page.addStyleTag({
    content: "*{-webkit-text-fill-color:transparent !important;text-shadow:none !important;}"
  });
  await page.waitForTimeout(180); // 等样式生效 + 入场动画收尾（0.11.xxx 踩过：没等淡入就量，误判 12 个）
  const shot = await page.screenshot({ animations: "disabled" });
  const dpr = await page.evaluate(() => window.devicePixelRatio || 1);
  const rows = await page.evaluate(MEASURE, {
    imageBase64: shot.toString("base64"),
    imageWidth: 0,
    imageHeight: 0,
    dpr
  });
  return rows.map((row) => ({ ...row, scene }));
}

async function openScene(context, scene) {
  const page = await context.newPage();
  page.on("pageerror", () => {});
  if (scene === "title") {
    // 标题页 = 职业选择弹窗（没有存档时 e2e 入口就停在这里）。
    await page.goto(BASE_URL, { waitUntil: "load" });
    await page.waitForFunction(
      () => {
        const modal = document.querySelector("#classModal");
        return modal && !modal.classList.contains("hidden");
      },
      { timeout: 30000 }
    );
    await page.waitForTimeout(600);
    return page;
  }
  // hud / shop 都从「已有存档进游戏」开始，避免职业弹窗混进测量。
  const save = makeSave();
  await context.addInitScript(
    ({ key, save }) => {
      if (sessionStorage.getItem("__contrastSeeded")) return;
      localStorage.setItem(key, JSON.stringify(save));
      sessionStorage.setItem("__contrastSeeded", "1");
    },
    { key: SAVE_KEY, save }
  );
  await enterGame(page, BASE_URL);
  await page.waitForTimeout(500);
  if (scene === "shop") {
    await page.keyboard.press("KeyF");
    await page.waitForFunction(() => !document.getElementById("shopCard")?.classList.contains("hidden"), null, { timeout: 8000 });
    await page.waitForTimeout(400);
  } else if (MODAL_SCENES[scene]) {
    const { button, modal } = MODAL_SCENES[scene];
    await page.click(button);
    await page.waitForFunction((id) => !document.getElementById(id)?.classList.contains("hidden"), modal.slice(1), { timeout: 8000 });
    await page.waitForTimeout(400);
  }
  return page;
}

async function main() {
  const browser = await chromium.launch(browserLaunchOptions());
  const context = await browser.newContext({ viewport: VIEWPORT, serviceWorkers: "block" });
  const all = [];
  for (const scene of SCENES) {
    const page = await openScene(context, scene);
    const rows = await measureScene(page, scene);
    await page.close();
    all.push(...rows);
  }
  await browser.close();

  const fails = all.filter((row) => row.status === "FAIL");
  const warns = all.filter((row) => row.status === "WARN");
  const sorted = [...all].sort((a, b) => a.ratio - b.ratio);
  if (!JSON_ONLY) {
    process.stdout.write(
      `\n[contrast] 场景 ${SCENES.join("/")} · 量到 ${all.length} 处文字 · FAIL ${fails.length} · WARN ${warns.length}\n`
    );
    const shown = SHOW_ALL ? sorted : sorted.slice(0, 12);
    process.stdout.write("[contrast] 最差：\n");
    for (const row of shown) {
      process.stdout.write(
        `  ${row.status.padEnd(4)} ${String(row.ratio).padStart(5)}:1 (需 ${row.need}) ` +
          `${row.scene}/${row.target} · ${row.size.toFixed(0)}px${row.outlined ? " · 有描边" : ""} · ${row.fg} on ${row.bg} · 「${row.text}」\n`
      );
    }
    const byScene = {};
    for (const row of all) {
      byScene[row.scene] = byScene[row.scene] || { total: 0, fail: 0, warn: 0 };
      byScene[row.scene].total += 1;
      if (row.status === "FAIL") byScene[row.scene].fail += 1;
      if (row.status === "WARN") byScene[row.scene].warn += 1;
    }
    for (const [scene, stat] of Object.entries(byScene)) {
      process.stdout.write(`[contrast] ${scene}：${stat.total} 处 · FAIL ${stat.fail} · WARN ${stat.warn}\n`);
    }
  }
  process.stdout.write(
    `CONTRAST ${JSON.stringify({
      ok: fails.length === 0,
      scenes: SCENES,
      total: all.length,
      fails: fails.length,
      warns: warns.length,
      worst: sorted.slice(0, 8).map(({ scene, target, text, ratio, need, outlined }) => ({ scene, target, text, ratio, need, outlined })),
      rows: SHOW_ALL ? sorted : undefined
    })}\n`
  );
  process.exit(fails.length ? 1 : 0);
}

main().catch((error) => {
  const message = String(error?.message || error);
  process.stderr.write(`[contrast] FAIL ${message}\n`);
  process.exit(/ECONNREFUSED|ERR_CONNECTION_REFUSED/i.test(message) ? 2 : 1);
});
