#!/usr/bin/env node
// 首领线冒烟（0.11.143）：线上把「清剿 8 只普通怪 → 进入击败裂碑领主」这条主线走通一遍。
//
// 为什么单独一条脚本：主冒烟 tools/online-smoke.cjs 要三档视口、每档 30–60 秒，塞进 2 分钟的清怪循环会把它拖到 10 分钟以上，
// 冷箱时更不可控。这里固定只跑一档（默认 desktop 1440×900），代价 2–3 分钟，只回答一个问题：
//   「线上把 8 只怪都打死后，任务真的从步骤 1 进到步骤 2 吗？」
// 用法：
//   npm run smoke:boss
//   ONEKNIFE_URL=https://.../ node tools/online-boss-smoke.cjs
//   node tools/online-boss-smoke.cjs --viewport=mobile-360
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("../tests/browser-options.cjs");
const { ensureDeferredCss } = require("../tests/game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "https://8080-agqxoy6u363jxgfufg2onqxbm4.instabox.tech/";
const VIEWPORTS = {
  desktop: { name: "desktop", width: 1440, height: 900 },
  mobile: { name: "mobile", width: 390, height: 844 },
  "mobile-360": { name: "mobile-360", width: 360, height: 640 }
};
const viewportName = (process.argv.find((arg) => arg.startsWith("--viewport=")) || "").split("=")[1] || "desktop";
const VIEWPORT = VIEWPORTS[viewportName] || VIEWPORTS.desktop;
// 清怪上限：本地实测 8 只需要约 120 秒；线上冷箱时首帧慢，留 240 秒上限，超时按失败报（不允许无限跑）。
const CLEAR_TIMEOUT_MS = Number(process.env.ONEKNIFE_BOSS_TIMEOUT_MS || 240000);

// 免费箱冷却时首探常 000 / 首跳超时（与 online-smoke 同一套退避）。
async function warmPublic(url, attempts = 12) {
  const version = new URL("/VERSION", url).toString();
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetch(version, { signal: AbortSignal.timeout(25000) });
      if (response.ok) {
        const value = (await response.text()).trim();
        if (attempt > 1) console.log(`[warm] 第 ${attempt} 次探活拿到 200（${value}）`);
        return value;
      }
    } catch {
      // 冷却中：继续等
    }
    console.log(`[warm] 第 ${attempt}/${attempts} 次探活失败，3s 后重试`);
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }
  throw new Error(`${version} 经 ${attempts} 次探活仍不可读，线上可能仍在冷却`);
}

async function gotoWithRetry(page, url, attempts = 4) {
  let lastError = null;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      await page.goto(url, { waitUntil: "load", timeout: 60000 });
      return;
    } catch (error) {
      lastError = error;
      console.log(`[retry] 第 ${attempt}/${attempts} 次进入页面失败：${error?.message || error}`);
      await warmPublic(url).catch(() => {});
    }
  }
  throw lastError;
}

// 只读 HUD 与任务面板：线上没有 E2E 桥，能读到的就是玩家看到的。
function readState(page) {
  return page.evaluate(() => {
    const obj = document.querySelector(".map-objective");
    const text = obj ? (obj.textContent || "").replace(/\s+/g, " ") : "";
    const killed = text.match(/(?:当前|普通怪)\s*(\d+)\/(\d+)/);
    const hp = (document.querySelector("#hpStat")?.textContent || "").match(/(\d+)\s*\/\s*(\d+)/);
    return {
      killed: killed ? Number(killed[1]) : -1,
      total: killed ? Number(killed[2]) : -1,
      hp: hp ? Number(hp[1]) : -1,
      hpMax: hp ? Number(hp[2]) : -1,
      objective: text.slice(0, 160)
    };
  });
}

(async () => {
  // 本地静态服务（127.0.0.1/localhost）没有 /VERSION，跳过暖机，直接进页面。
  const isLocal = /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])/.test(BASE_URL);
  const version = isLocal ? "local" : await warmPublic(BASE_URL);
  console.log(`[boss-smoke] 线上 VERSION=${version}，视口 ${VIEWPORT.width}×${VIEWPORT.height}`);
  const browser = await chromium.launch(browserLaunchOptions());
  const context = await browser.newContext({ viewport: { width: VIEWPORT.width, height: VIEWPORT.height } });
  const page = await context.newPage();
  const pageErrors = [];
  // 0.11.160 自检开关：把商店分块的首个请求打挂，用来验证「8 次开店全败 → 刷新兜底」这条路真的通。
  // 只打挂前 N 次（默认 1 次）：Chrome module map 会让同一 URL 不再发请求，1 次足够让整局开不了店。
  const shopAbortCount = Number(process.env.ONEKNIFE_BOSS_SHOP_ABORT || 0);
  let shopAbortUsed = 0;
  if (shopAbortCount > 0) {
    await page.route("**/chunks/shop-ui-*.js", async (route) => {
      if (shopAbortUsed < shopAbortCount) {
        shopAbortUsed += 1;
        await route.abort("failed");
        return;
      }
      await route.continue();
    });
    console.log(`[boss-smoke] 自检：打挂商店分块前 ${shopAbortCount} 次请求，验证刷新兜底`);
  }
  page.on("pageerror", (error) => pageErrors.push(String(error && error.message ? error.message : error)));

  let status = 0;
  try {
    await gotoWithRetry(page, BASE_URL);
    await page.waitForFunction(() => document.querySelectorAll("#classOptions .class-option").length === 3, null, { timeout: 30000 });
    await page.click("#classOptions .class-option");
    await ensureDeferredCss(page);
    await page.waitForFunction(() => document.querySelector("#classModal")?.hidden !== false, null, { timeout: 15000 }).catch(() => {});
    // 窄屏 HUD 文本写入晚于职业卡收起（0.11.142 踩过），这里先等血量可读再动手。
    await page.waitForFunction(() => /\d+\s*\/\s*\d+/.test(document.querySelector("#hpStat")?.textContent || ""), null, { timeout: 20000 });
    await page.click("#gameCanvas").catch(() => {});

    const start = Date.now();
    let state = await readState(page);
    assert.ok(state.killed >= 0 && state.total === 8, `读不到普通怪进度（${state.objective}）`);
    console.log(`[boss-smoke] 开局：${state.killed}/${state.total}，HP ${state.hp}/${state.hpMax}`);

    // 四个方向轮流走 + 连按普攻：地图 seed 每局随机，不能假设怪总在同一侧。
    const dirs = ["d", "s", "a", "w"];
    let tick = 0;
    while (state.killed < state.total && Date.now() - start < CLEAR_TIMEOUT_MS) {
      const dir = dirs[tick % dirs.length];
      tick += 1;
      await page.keyboard.down(dir);
      await page.waitForTimeout(900);
      await page.keyboard.up(dir);
      for (let i = 0; i < 8; i += 1) {
        await page.keyboard.press("x");
        await page.waitForTimeout(120);
      }
      // 血量掉到 45% 以下就喝药，否则清怪循环会被打死中断（药水开局 3 瓶）。
      if (state.hp > 0 && state.hpMax > 0 && state.hp / state.hpMax < 0.45) {
        await page.click("#potionBtn").catch(() => {});
        await page.waitForTimeout(400);
      }
      state = await readState(page);
    }

    const seconds = ((Date.now() - start) / 1000).toFixed(0);
    assert.equal(state.total, 8, `普通怪总数不是 8（${state.objective}）`);
    assert.equal(state.killed, state.total, `${CLEAR_TIMEOUT_MS / 1000}s 内只清掉 ${state.killed}/${state.total}（${state.objective}）`);
    // 步骤必须真的翻页：这是「清剿完成 → 首领阶段」的唯一玩家可见证据。
    await page.waitForFunction(() => (document.querySelector(".map-objective")?.textContent || "").includes("步骤 2"), null, {
      timeout: 10000
    });
    const finalState = await readState(page);
    assert.ok(finalState.objective.includes("裂碑领主"), `步骤 2 里没提到裂碑领主（${finalState.objective}）`);
    assert.deepEqual(pageErrors, [], `页面异常 ${JSON.stringify(pageErrors)}`);
    // 深度段（默认开）：清剿拿到的金币真能在镇上花掉。
    // 归一化 → 进镇 → 开店 → 买一瓶药水，四步都必须成立，否则「打怪→掉钱→消费」这条闭环对玩家是断的。
    const coords = () =>
      page.evaluate(() => {
        const text = document.querySelector("#coords")?.textContent || "";
        const match = text.match(/(-?\d+)\s*,\s*(-?\d+)/);
        return match ? { x: Number(match[1]), y: Number(match[2]) } : null;
      });
    // 通用闭环走位：按主导轴逐段逼近目标坐标（HUD 坐标是玩家可见的唯一位置来源）。
    const walkTo = async (target, tolerance = 26, maxSteps = 60) => {
      for (let step = 0; step < maxSteps; step += 1) {
        const here = await coords();
        assert.ok(here, "读不到 HUD 坐标（#coords），无法导航");
        const dx = target.x - here.x;
        const dy = target.y - here.y;
        if (Math.abs(dx) <= tolerance && Math.abs(dy) <= tolerance) return true;
        const key = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "d" : "a") : dy > 0 ? "s" : "w";
        const hold = Math.min(800, Math.max(180, (Math.abs(dx) > Math.abs(dy) ? Math.abs(dx) : Math.abs(dy)) * 2));
        await page.keyboard.down(key);
        await page.waitForTimeout(hold);
        await page.keyboard.up(key);
      }
      return false;
    };
    const DEEP = process.env.ONEKNIFE_BOSS_DEEP !== "0";
    if (DEEP) {
      // 0.11.148：升级链路。清完 8 只约 96 经验（8 × 12），再补一只正好跨过 100 → Lv.2。
      // 断言三件事：顶栏「技能」角标出现、技能面板能打开并显示可用点数、经验条回落到 < nextExp。
      const expState = () =>
        page.evaluate(() => {
          const match = (document.querySelector("#expText")?.textContent || "").match(/(\d+)\s*\/\s*(\d+)/);
          return match ? { exp: Number(match[1]), next: Number(match[2]) } : null;
        });
      const skillBadge = () =>
        page.evaluate(() => {
          const badge = document.querySelector("#skillPointBadge");
          return {
            visible: Boolean(badge) && !badge.classList.contains("hidden"),
            points: Number((badge?.textContent || "0").trim() || 0)
          };
        });
      const expBefore = await expState();
      assert.ok(expBefore, "读不到经验条（#expText）");
      const badgeBefore = await skillBadge();
      // 清怪过程中就可能已经跨过 100 经验升级（实测 8 只刚好压线），此时角标已亮，不必再补杀。
      let leveled = badgeBefore.visible && badgeBefore.points > 0;
      if (leveled) console.log(`[boss-smoke] 清怪阶段已升级：技能点角标 ${badgeBefore.points}`);
      const levelDeadline = Date.now() + 120000;
      while (!leveled && Date.now() < levelDeadline) {
        const dir = dirs[tick % dirs.length];
        tick += 1;
        await page.keyboard.down(dir);
        await page.waitForTimeout(900);
        await page.keyboard.up(dir);
        for (let i = 0; i < 8; i += 1) {
          await page.keyboard.press("x");
          await page.waitForTimeout(120);
        }
        const hpState = await readState(page);
        if (hpState.hp > 0 && hpState.hpMax > 0 && hpState.hp / hpState.hpMax < 0.45) {
          await page.click("#potionBtn").catch(() => {});
          await page.waitForTimeout(400);
        }
        const badgeState = await skillBadge();
        leveled = badgeState.visible && badgeState.points > 0;
      }
      assert.ok(leveled, "补杀一只后没有拿到技能点角标（升级没触发）");
      const expAfter = await expState();
      // 补杀触发升级时经验必须回落（96+12 越过 100）；若清怪阶段已升级，经验条已经是新一轮进度，不做回落断言。
      if (!badgeBefore.visible) {
        assert.ok(
          expAfter && expAfter.exp < expBefore.next,
          `升级后经验条没有回落（${JSON.stringify(expBefore)} → ${JSON.stringify(expAfter)}）`
        );
      }
      // 技能面板：点顶栏「技能」必须打开展示可用点数（升级后的技能点对玩家可见、可用）。
      await page.click("#skillBtn");
      await page.waitForFunction(() => document.querySelector("#skillModal")?.classList.contains("hidden") === false, null, {
        timeout: 8000
      });
      const pointsText = await page.evaluate(() => (document.querySelector("#skillModalPoints")?.textContent || "").trim());
      assert.match(pointsText, /可用技能点：[1-9]/, `技能面板没显示可用技能点（${pointsText}）`);
      // 关闭走面板内的「关闭」按钮：弹层覆盖顶栏，再点 #skillBtn 会被拦截。
      await page.click("#skillModal [data-close-modal]");
      await page.waitForFunction(() => document.querySelector("#skillModal")?.classList.contains("hidden"), null, { timeout: 8000 });
      console.log(
        `[boss-smoke] 升级 OK：经验 ${expBefore.exp}/${expBefore.next} → ${expAfter.exp}/${expAfter.next}，技能点角标 ${(await skillBadge()).points}，面板「${pointsText}」`
      );
      const shopOpen = () =>
        page.evaluate(() => {
          const card = document.querySelector("#shopCard");
          return Boolean(card) && !card.classList.contains("hidden") && getComputedStyle(card).display !== "none";
        });
      const gold = () => page.evaluate(() => Number((document.querySelector("#goldText")?.textContent || "").match(/\d+/)?.[0] || -1));
      const potions = () => page.evaluate(() => Number((document.querySelector("#potionCount")?.textContent || "").trim() || -1));

      // 0.11.144：改成闭环导航——读 HUD 的「坐标 X, Y」往镇中心走。
      // 之前用「先贴左上角再定时走」的盲走，线上被首领推挤/打退后就偏了（0.11.143 线上实测没进镇）。
      // 灰烬村外 townRect = { x:150, y:950, w:360, h:300 }，内缩 28 后安全区是 178–482 / 978–1222，取中心 330,1100。
      // 0.11.147：只用一次 F 会偶发失败（线上实测 1 失败 1 通过）——大概率是到点时刚好被怪顶到边缘，
      // 或 F 被「拾取」分支吃掉。改成「走准 + 抖动重试 + 读 toast」，把偶发压掉。
      const toastText = () => page.evaluate(() => (document.querySelector("#toast")?.textContent || "").trim());
      // 0.11.160：把「开店」抽成可复用重试，并在 8 次全败后做一次刷新兜底。
      // 背景：0.11.157 的商店事故证明「懒包一局内可能永久打不开」，玩家可恢复路径只有刷新；
      // 冒烟脚本如果直接把这种状态判红，会把「玩家刷新就能继续」误报成版本回归。
      const tryOpenShop = async (attempts) => {
        for (let attempt = 0; attempt < attempts; attempt += 1) {
          // 每次重试都重新对准镇中心（容差收到 16，避免站边线上被判定为镇外）。
          await walkTo({ x: 330, y: 1100 }, 16, 20);
          // F 在城镇里是「开/关」开关：如果面板已经开着再按一次就等于关掉。
          // 所以按之前先看一次，按之后再多等几帧（窄屏 renderAll 有排期），避免自己把刚打开的面板关掉。
          await page.waitForTimeout(200);
          if (await shopOpen()) return true;
          await page.keyboard.press("f");
          await page.waitForTimeout(700);
          if (await shopOpen()) return true;
          if (process.env.ONEKNIFE_BOSS_DEBUG)
            console.log(
              `[boss-smoke][debug] 开店第 ${attempt + 1} 次：坐标 ${JSON.stringify(await coords())}，toast「${await toastText()}」`
            );
          // 换个小方向挪一点再试：怪物推挤会让人刚好卡在 townRect 内缩边界外。
          const nudge = ["d", "s", "a", "w"][attempt % 4];
          await page.keyboard.down(nudge);
          await page.waitForTimeout(220);
          await page.keyboard.up(nudge);
        }
        return await shopOpen();
      };
      let navigated = await tryOpenShop(8);
      if (!navigated) {
        // 刷新兜底：存档已在，刷新后自动续玩；module map 重置后商店分块能重新拉到。
        console.log(`[boss-smoke] 开店 8 次全败：坐标 ${JSON.stringify(await coords())}，toast「${await toastText()}」→ 刷新后重试`);
        await page.reload({ waitUntil: "load" });
        await page.waitForFunction(() => /\d+\s*\/\s*\d+/.test(document.querySelector("#hpStat")?.textContent || ""), null, {
          timeout: 40000
        });
        await page.waitForFunction(() => /-?\d+\s*,\s*-?\d+/.test(document.querySelector("#coords")?.textContent || ""), null, {
          timeout: 20000
        });
        await page.waitForTimeout(1200);
        navigated = await tryOpenShop(4);
        console.log(`[boss-smoke] 刷新兜底：${navigated ? "开店成功" : "仍然失败"}`);
      }
      const opened = navigated || (await shopOpen());
      assert.ok(opened, "走到镇里按 F 也没打开商店面板（#shopCard 一直 hidden）");

      const goods = await page.evaluate(() =>
        [...document.querySelectorAll("#shopCard .shop-good")].map((el) => ({
          name: el.querySelector("strong")?.textContent?.trim() || "",
          price: Number((el.querySelector(".link-button")?.textContent || "").match(/\d+/)?.[0] || 0),
          disabled: Boolean(el.querySelector(".link-button")?.disabled)
        }))
      );
      assert.ok(goods.length >= 3, `商店货架只有 ${goods.length} 件，明显没渲染全`);
      const goldBefore = await gold();
      const potionsBefore = await potions();
      assert.ok(goldBefore >= 0, "读不到金币（#goldText）");
      const affordable = goods.findIndex((good) => !good.disabled && good.price > 0);
      assert.ok(affordable >= 0, `金币 ${goldBefore}，货架上没有一件买得起`);
      const bought = goods[affordable];

      await page.evaluate((index) => {
        const buttons = [...document.querySelectorAll("#shopCard .shop-good .link-button")];
        buttons[index].click();
      }, affordable);
      await page.waitForTimeout(700);
      const goldAfter = await gold();
      const potionsAfter = await potions();
      assert.equal(
        goldAfter,
        goldBefore - bought.price,
        `买了「${bought.name}」（${bought.price} 金币）后金币 ${goldBefore} → ${goldAfter}`
      );
      // 生命药水会直接进背包数（#potionCount），其它材料只扣钱；两种都接受，只要钱真的扣了。
      if (bought.name.includes("生命药水")) {
        assert.equal(potionsAfter, potionsBefore + 1, `买了药水但数量没涨（${potionsBefore} → ${potionsAfter}）`);
      }
      console.log(
        `[boss-smoke] 城镇购物 OK：${bought.name} ${bought.price} 金币，金币 ${goldBefore}→${goldAfter}，药水 ${potionsBefore}→${potionsAfter}`
      );
      // 0.11.171：商店打开时世界是暂停的，不关店就走不动（下面还要走去打首领）。
      // F 在 reason="shop" 下被放行，按一下即关店 + 解冻。
      if (await shopOpen()) {
        await page.keyboard.press("f");
        await page.waitForTimeout(500);
        assert.equal(await shopOpen(), false, "按 F 没能关掉商店（0.11.171 起不关店就走不动）");
        console.log("[boss-smoke] 关店 OK：F 关闭商店并解冻世界");
      }
    }

    // 首领本体（0.11.145）：走到固定刷点 (1980,760) 把「裂碑领主」打掉。
    // 这是整张图最后一个 P0 链路：首领血量、阶段切换（1/2 → 2/2）、击破后的步骤 3 都在这一段里。
    const bossAlert = () => page.evaluate(() => document.querySelector(".boss-alert")?.innerText?.replace(/\s+/g, " ") || "");
    const bossPercent = async () => {
      const text = await bossAlert();
      const match = text.match(/(\d+)%/);
      return match ? Number(match[1]) : text.includes("已击破") ? 0 : -1;
    };
    const atBoss = await walkTo({ x: 1980, y: 760 }, 70, 70);
    assert.ok(atBoss, "闭环走位没能走到首领刷点（1980,760）");
    let percent = await bossPercent();
    assert.ok(percent > 0, `走到首领刷点但读不到首领血量（${await bossAlert()}）`);
    const bossStart = Date.now();
    while (Date.now() - bossStart < 180000) {
      percent = await bossPercent();
      if (percent === 0) break;
      for (let i = 0; i < 6; i += 1) {
        await page.keyboard.press("x");
        await page.waitForTimeout(120);
      }
      const vitalsNow = await readState(page);
      if (vitalsNow.hp > 0 && vitalsNow.hpMax > 0 && vitalsNow.hp / vitalsNow.hpMax < 0.5) {
        await page.click("#potionBtn").catch(() => {});
        await page.waitForTimeout(250);
      }
      // 被打退就再走回去：首领会把玩家顶开，光站着按 x 会空挥。
      const drift = await page.evaluate(() => {
        const text = document.querySelector("#coords")?.textContent || "";
        const match = text.match(/(-?\d+)\s*,\s*(-?\d+)/);
        return match ? { x: Number(match[1]), y: Number(match[2]) } : null;
      });
      if (drift && Math.hypot(drift.x - 1980, drift.y - 760) > 80) {
        await walkTo({ x: 1980, y: 760 }, 60, 6);
      }
    }
    percent = await bossPercent();
    assert.equal(percent, 0, `180s 内首领只打到 ${percent}% 血量`);
    // 首领是主动追击的，死亡点不一定是固定刷点（实测会离刷点 100px 以上）。
    // 掉落生成在「尸体坐标 ±30/±24」，而拾取半径 85——所以记下击破瞬间的玩家坐标当搜索中心。
    const corpsePoint = (await coords()) || { x: 1980, y: 760 };
    // 0.11.160：刷新兜底之后这一跳会慢一些（续玩 + 重新拉分块），10s 曾不够，放到 20s。
    await page.waitForFunction(() => (document.querySelector(".map-objective")?.textContent || "").includes("步骤 3"), null, {
      timeout: 20000
    });
    console.log(`[boss-smoke] 首领击破 OK：裂碑领主 100% → 0%（${((Date.now() - bossStart) / 1000).toFixed(0)}s），任务进入步骤 3`);

    // 装备拾取 / 穿戴（0.11.149）：首领必掉装备，但装备不会自动拾取——必须走近按 F 才进背包，
    // 再把背包里的格子点一下才会真正穿上（`main.js` 的 `equipItem`）。这条链断了玩家打完首领等于白打。
    const gearCount = () =>
      page.evaluate(() => {
        const text = document.querySelector("#inventoryCount")?.textContent || "";
        const match = text.match(/(\d+)\/12/);
        return match ? Number(match[1]) : -1;
      });
    const powerValue = () =>
      page.evaluate(() => Number((document.querySelector("#powerText")?.textContent || "").match(/(\d+)/)?.[1] || -1));
    const bagVisible = await page.evaluate(() => {
      const card = document.querySelector(".inventory-card");
      return Boolean(card) && getComputedStyle(card).display !== "none";
    });
    let gearResult = "无面板";
    let enhanceResult = "无装备";
    if (!bagVisible) {
      // 窄屏侧栏收进抽屉，脚本不点开它（避免与「不遮挡战斗区」的移动端布局打架）。
      console.log("[boss-smoke] 当前视口没有常驻背包面板，跳过装备拾取/穿戴");
    } else {
      const powerBefore = await powerValue();
      const gearBefore = await gearCount();
      assert.ok(gearBefore >= 0, "读不到背包格数（#inventoryCount）");
      let gearNow = gearBefore;
      // 首领 2 次掉落里「至少一件装备」的概率约 79%（装备权重 0.538/次），本来就会有空手局。
      // 掉落位置在尸体 ±38px，拾取半径 85；但首领是追击型且会把玩家击退，所以按同心环扫掠。
      const sweepRing = async (radius) => {
        for (let index = 0; index < 8; index += 1) {
          const angle = (Math.PI / 4) * index;
          const target = { x: corpsePoint.x + Math.cos(angle) * radius, y: corpsePoint.y + Math.sin(angle) * radius };
          // 击破瞬间常被击退 100–200px，8 步走不到位，给到 30 步。
          await walkTo(target, 35, 30);
          for (let press = 0; press < 2; press += 1) {
            await page.keyboard.press("f");
            await page.waitForTimeout(260);
            const now = await gearCount();
            if (now > gearBefore) return now;
          }
        }
        return gearNow;
      };
      for (const radius of [0, 60, 120, 180]) {
        if (gearNow > gearBefore) break;
        gearNow = await sweepRing(radius);
        const vitals = await readState(page);
        if (vitals.hp > 0 && vitals.hpMax > 0 && vitals.hp / vitals.hpMax < 0.4) {
          await page.click("#potionBtn").catch(() => {});
          await page.waitForTimeout(300);
        }
        // 万一首领战里被打死复活回营地：先跑回尸体附近再继续扫。
        const here = await coords();
        if (here && Math.hypot(here.x - corpsePoint.x, here.y - corpsePoint.y) > 400) {
          await walkTo(corpsePoint, 60, 40);
        }
      }
      if (gearNow <= gearBefore) {
        // 兜底 1：多步走回击破点原地连按 F（被击退后常见 100–200px 偏移）。
        await walkTo(corpsePoint, 25, 80);
        for (let press = 0; press < 8 && gearNow <= gearBefore; press += 1) {
          await page.keyboard.press("f");
          await page.waitForTimeout(300);
          gearNow = await gearCount();
        }
      }
      if (gearNow <= gearBefore) {
        // 兜底 2：首领那次没掉装备就现场刷几只小怪（每只约 15.8% 掉装备），最多补 110 秒。
        // 这样「装备拾取 / 穿戴」这条链在绝大多数轮次里都能被真的走一遍，而不是长期落在 SKIP。
        const fishDeadline = Date.now() + 110000;
        while (Date.now() < fishDeadline && gearNow <= gearBefore) {
          const dir = dirs[tick % dirs.length];
          tick += 1;
          await page.keyboard.down(dir);
          await page.waitForTimeout(700);
          await page.keyboard.up(dir);
          for (let i = 0; i < 8; i += 1) {
            await page.keyboard.press("x");
            await page.waitForTimeout(120);
          }
          const vitals = await readState(page);
          if (vitals.hp > 0 && vitals.hpMax > 0 && vitals.hp / vitals.hpMax < 0.4) {
            await page.click("#potionBtn").catch(() => {});
            await page.waitForTimeout(300);
          }
          for (let press = 0; press < 3; press += 1) {
            await page.keyboard.press("f");
            await page.waitForTimeout(260);
            gearNow = await gearCount();
            if (gearNow > gearBefore) break;
          }
        }
      }
      if (gearNow <= gearBefore) {
        // 空手局不算失败，但要明确打出 SKIP，避免把「没掉」当成「捡不起来」。
        const here = await coords();
        const toastText = await page.evaluate(() => (document.querySelector("#toast")?.textContent || "").trim());
        gearResult = "SKIP";
        console.log(
          `[boss-smoke] 装备 SKIP：本轮首领没掉装备（击破点 ${JSON.stringify(corpsePoint)}，当前 ${JSON.stringify(here)}，背包「${await page.evaluate(() => document.querySelector("#inventoryCount")?.textContent || "")}」，toast「${toastText}」）`
        );
      } else {
        const slot = await page.evaluate(() => {
          const slots = [...document.querySelectorAll("#inventoryGrid [data-item-index]")];
          const target = slots.find((el) => !el.classList.contains("empty") && (el.getAttribute("title") || "").includes("有效战力"));
          if (!target) return null;
          return { index: Number(target.dataset.itemIndex), name: (target.getAttribute("title") || "").split("：")[0] };
        });
        assert.ok(slot, "背包里找不到可穿戴的装备格");
        await page.evaluate((index) => document.querySelector(`#inventoryGrid [data-item-index="${index}"]`).click(), slot.index);
        await page.waitForTimeout(600);
        const gearAfter = await gearCount();
        assert.equal(gearAfter, gearNow - 1, `穿戴后背包格数没减少（${gearNow} → ${gearAfter}）`);
        const equippedTitles = await page.evaluate(() =>
          [...document.querySelectorAll("#equipmentGrid .equipment-slot")].map((el) => el.getAttribute("title") || "").join(" | ")
        );
        assert.ok(equippedTitles.includes(slot.name), `装备栏里找不到刚穿的「${slot.name}」`);
        gearResult = "OK";
        // 强化链路（0.11.152）：装备槽点击是两段式——第一次只弹报价，3 秒内再点一次才真扣钱执行。
        // +1 的成功率固定 100%，所以这里可以断言「金币正好少一个报价、装备出现 +1」。
        const slotKey = await page.evaluate((name) => {
          const button = [...document.querySelectorAll("#equipmentGrid .equipment-slot")].find((el) =>
            (el.getAttribute("title") || "").includes(name)
          );
          return button ? button.dataset.equipSlot : null;
        }, slot.name);
        enhanceResult = "跳过";
        if (slotKey) {
          // 购物那段定义的 gold() 在它自己的块作用域里，这里另起一个同口径读数。
          const goldNow = () =>
            page.evaluate(() => Number((document.querySelector("#goldText")?.textContent || "").match(/\d+/)?.[0] || -1));
          const goldBeforeEnhance = await goldNow();
          const slotSelector = `#equipmentGrid [data-equip-slot="${slotKey}"]`;
          await page.click(slotSelector);
          await page.waitForTimeout(220);
          // toast 是队列，「首领结算完成 / 已通关」等消息会顶在前面，报价文案不一定能在 3 秒窗口内读到。
          // 所以判据用按钮自己的两段式确认态（`dataset.confirm = "1"`），金额只按前后金币差断言。
          const quoteState = await page.evaluate((selector) => {
            const button = document.querySelector(selector);
            return {
              confirming: button?.dataset.confirm === "1",
              toast: (document.querySelector("#toast")?.textContent || "").trim()
            };
          }, slotSelector);
          if (/金币不足|需要 1 件材料/.test(quoteState.toast) && !quoteState.confirming) {
            enhanceResult = "SKIP";
            console.log(`[boss-smoke] 强化 SKIP：报价被拒（${quoteState.toast}）`);
          } else {
            assert.ok(quoteState.confirming, `点装备槽没进入强化确认态（toast「${quoteState.toast}」）`);
            await page.click(slotSelector);
            await page.waitForTimeout(700);
            const goldAfterEnhance = await goldNow();
            assert.ok(
              goldAfterEnhance >= 0 && goldAfterEnhance < goldBeforeEnhance,
              `强化 +1 后金币没减少（${goldBeforeEnhance} → ${goldAfterEnhance}）`
            );
            const slotText = await page.evaluate((selector) => document.querySelector(selector)?.textContent || "", slotSelector);
            assert.match(slotText, /\+1/, `强化后装备槽没显示 +1（「${slotText}」）`);
            const enhanceToast = await page.evaluate(() => (document.querySelector("#toast")?.textContent || "").trim());
            console.log(
              `[boss-smoke] 强化 OK：「${slot.name}」+1，金币 ${goldBeforeEnhance}→${goldAfterEnhance}（-${goldBeforeEnhance - goldAfterEnhance}，toast「${enhanceToast}」）`
            );
            enhanceResult = "OK";
          }
        }
        const powerAfter = await powerValue();
        console.log(
          `[boss-smoke] 装备 OK：拾取「${slot.name}」，背包 ${gearBefore}→${gearNow}→${gearAfter}，战力 ${powerBefore}→${powerAfter}`
        );
      }
    }

    // 换图链路（0.11.146）：击破首领后按 T 进「雾松林」，确认框要点「仍要进入」。
    // 换图涉及存档写盘、地图资源按需加载、HUD 重建三件事，是「一关打完能不能继续玩」的分界。
    const mapTitle = () => page.evaluate(() => (document.querySelector("#mapTitle")?.textContent || "").trim());
    const titleBefore = await mapTitle();
    // 步骤 3 后目标卡上会出现「前往出口 ▶」（#travelBtn）。点它比按 T 可靠。
    // 注意：确认弹层只在「等级 < 目标图门槛 - 2」时出现（`tryTravel` 里的低等级保护），
    // 所以这里不能死等弹层——先点按钮，若弹层出现就点「仍要进入」，没出现说明直接换图。
    await page.click(".map-objective .objective-travel", { timeout: 5000 });
    await page.waitForTimeout(500);
    const needsConfirm = await page.evaluate(() => {
      const dialog = document.querySelector("#travelConfirm");
      return Boolean(dialog) && !dialog.classList.contains("hidden");
    });
    if (needsConfirm) {
      await page.click("#travelConfirm [data-travel-ok]");
    }
    await page.waitForFunction(() => /雾松林/.test(document.querySelector("#mapTitle")?.textContent || ""), null, { timeout: 30000 });
    const titleAfter = await mapTitle();
    assert.notEqual(titleAfter, titleBefore, `换图后地图标题没变（仍是「${titleAfter}」）`);
    const arrived = await readState(page);
    assert.ok(arrived.killed >= 0, `换图后读不到新关卡进度（${arrived.objective}）`);
    console.log(`[boss-smoke] 换图 OK：「${titleBefore}」→「${titleAfter}」，新关卡 ${arrived.killed}/${arrived.total}`);

    // 第二关小样本（0.11.151 起）：换图不能只看标题——新图是懒加载资源，如果没刷怪或战斗循环没接上，
    // 玩家会卡在 0/10 打不动。这里在雾松林连清 N 只（默认 3），断言任务面板击杀数真实累加。
    // 0.11.154：从 1 只扩到 3 只——1 只只能证明「第一只能打」，3 只才覆盖「打完一只后仍在刷怪 / 计数继续累加」。
    const beforeKills = arrived.killed;
    const targetKills = Math.max(1, Number(process.env.ONEKNIFE_BOSS_SECOND_KILLS || 3));
    let nowKills = beforeKills;
    // 雾松林怪群在东侧（实测 x≈1200–1800），出生点在最西 (90,760)；盲走 0.8s × N 次根本走不到。
    // 用 HUD 坐标往东推进：每轮走一批、打一批，打不到就继续往东推进。
    let huntX = 900;
    const secondDeadline = Date.now() + 180000;
    while (Date.now() < secondDeadline && nowKills < beforeKills + targetKills) {
      await walkTo({ x: huntX, y: 800 }, 120, 30);
      // 每轮多按几下：连续击杀时目标可能已换到相邻怪，多给 4 次攻击的余量。
      for (let i = 0; i < 14; i += 1) {
        await page.keyboard.press("x");
        await page.waitForTimeout(120);
      }
      const vitals = await readState(page);
      if (vitals.hp > 0 && vitals.hpMax > 0 && vitals.hp / vitals.hpMax < 0.45) {
        await page.click("#potionBtn").catch(() => {});
        await page.waitForTimeout(300);
      }
      nowKills = vitals.killed;
      if (nowKills >= beforeKills + targetKills) break;
      huntX = huntX >= 2100 ? 600 : huntX + 350;
    }
    // 第二轮击杀是「刷怪是否续上」的判据：只到 1 只不算通过。
    if (nowKills < beforeKills + targetKills) {
      throw new Error(`第二关只打到 ${nowKills - beforeKills}/${targetKills} 只（${nowKills}/${arrived.total}），刷怪或计数没续上`);
    }
    console.log(
      `[boss-smoke] 第二关战斗 OK：「${titleAfter}」击杀 ${beforeKills} → ${nowKills}/${arrived.total}（本轮 +${nowKills - beforeKills}，目标 ${targetKills}）`
    );

    // 第二关首领（0.11.163）：只打小怪证明不了「换图后整条战斗链还在」——
    // 第二关首领是独立配置（森林巨猿 1400 HP、2 阶段、logs 特技），刷点 (1980,700) 与首图不同。
    // 默认开启，ONEKNIFE_BOSS_SECOND_BOSS=0 可跳过（用于只想快速验换图的场合）。
    let secondBossResult = "SKIP";
    if (process.env.ONEKNIFE_BOSS_SECOND_BOSS !== "0") {
      const atSecondBoss = await walkTo({ x: 1980, y: 700 }, 70, 80);
      assert.ok(atSecondBoss, "雾松林走不到第二关首领刷点（1980,700）");
      let secondPercent = await bossPercent();
      // 刚走到可能刚好在警戒圈外，给 6 秒等面板出现。
      for (let i = 0; i < 12 && secondPercent < 0; i += 1) {
        await page.waitForTimeout(500);
        secondPercent = await bossPercent();
      }
      assert.ok(secondPercent > 0, `走到雾松林首领刷点但读不到首领血量（${await bossAlert()}）`);
      const secondStart = Date.now();
      let died = false;
      while (Date.now() - secondStart < 180000) {
        secondPercent = await bossPercent();
        if (secondPercent === 0) break;
        for (let i = 0; i < 6; i += 1) {
          await page.keyboard.press("x");
          await page.waitForTimeout(120);
        }
        const vitals = await readState(page);
        if (vitals.hp <= 0) {
          died = true;
          break;
        }
        if (vitals.hp / vitals.hpMax < 0.55) {
          await page.click("#potionBtn").catch(() => {});
          await page.waitForTimeout(250);
        }
        const driftTo = await coords();
        if (driftTo && Math.hypot(driftTo.x - 1980, driftTo.y - 700) > 80) {
          await walkTo({ x: 1980, y: 700 }, 60, 8);
        }
      }
      assert.equal(died, false, "打第二关首领时被打死（玩家强度不够，需要平衡或换更强的路线）");
      secondPercent = await bossPercent();
      assert.equal(secondPercent, 0, `180s 内雾松林首领只打到 ${secondPercent}% 血量`);
      const secondObjective = await page.evaluate(() =>
        (document.querySelector(".map-objective")?.textContent || "").replace(/\s+/g, " ").trim()
      );
      // 第二关的「步骤」按清剿计数推进，打首领不会推进它——所以这里不能断言步骤。
      // 之前写成 /步骤 3|出口/ 是错的：它靠文本里偶然出现的「出口」蒙对，等于假绿。
      assert.ok(secondObjective.length > 0, "第二关首领击破后任务面板读不到内容（HUD 崩了）");
      const bossGone = await page.evaluate(() => {
        const text = (document.querySelector(".boss-alert")?.innerText || "").replace(/\s+/g, " ");
        return /已击破/.test(text) || text.trim() === "";
      });
      assert.ok(bossGone, `第二关首领血量归零但面板没显示击破（${await bossAlert()}）`);
      secondBossResult = `${((Date.now() - secondStart) / 1000).toFixed(0)}s`;
      // 收尾闭环：进度条件是「击杀数达标 && 首领已击破」，两者都满足才会进步骤 3（前往出口）。
      // 这里接着把普通怪清到 10，验证「先打首领再清怪」这种乱序玩法同样能通关（不会卡死）。
      const secondClearDeadline = Date.now() + 180000;
      let clearKills = (await readState(page)).killed;
      let sweepX = 1200;
      while (Date.now() < secondClearDeadline && clearKills < arrived.total) {
        await walkTo({ x: sweepX, y: 800 }, 120, 25);
        for (let i = 0; i < 14; i += 1) {
          await page.keyboard.press("x");
          await page.waitForTimeout(110);
        }
        const vitals = await readState(page);
        if (vitals.hp > 0 && vitals.hpMax > 0 && vitals.hp / vitals.hpMax < 0.45) {
          await page.click("#potionBtn").catch(() => {});
          await page.waitForTimeout(300);
        }
        clearKills = vitals.killed;
        if (clearKills >= arrived.total) break;
        sweepX = sweepX >= 2100 ? 600 : sweepX + 350;
      }
      assert.equal(clearKills, arrived.total, `第二关首领已死但普通怪只清到 ${clearKills}/${arrived.total}`);
      await page.waitForFunction(() => /步骤 3/.test(document.querySelector(".map-objective")?.textContent || ""), null, {
        timeout: 15000
      });
      console.log(`[boss-smoke] 第二关通关 OK：首领先死 + 普通怪 ${clearKills}/${arrived.total} → 步骤 3（前往出口）`);
      console.log(`[boss-smoke] 第二关首领 OK：「森林巨猿」击破（${secondBossResult}），任务面板「${secondObjective.slice(0, 40)}」`);
    }

    console.log(
      `PASS 首领线 清剿 ${state.killed}/${state.total} 用时 ${seconds}s、任务进入步骤 2（裂碑领主）${DEEP ? `、升级 OK、城镇购物 OK、首领击破 OK、装备拾取穿戴 ${gearResult}、强化 ${enhanceResult}、换图 OK、第二关战斗 OK、第二关首领 ${secondBossResult}、第二关通关 OK` : ""}、错误 0`
    );
  } catch (error) {
    status = 1;
    console.log(`FAIL ${error?.message || error}`);
  } finally {
    await context.close();
    await browser.close();
  }
  process.exit(status);
})();
