// 0.11.171 回归：商店浮层打开时，世界必须真的停下来。
//
// 背景：0.11.170 把竖屏商店抬成了满宽浮层（横屏/短屏早就是覆盖画布的浮层）。浮层一盖，
// 玩家既看不见战斗也没法走位，只能在比价、重铸、买药的时候被怪贴脸打——这不是「难度」，
// 是玩不了。现在打开商店即 setPaused(true, "shop")：不弹暂停遮罩（浮层自己就是遮罩），
// 关店（关闭键 / F / 暂停键 / 离开城镇）一律解冻。
//
// 关键约束（本用例重点盯）：
//   1. 暂停期间交易必须还能用（买药扣钱加药），否则等于把人锁在一个点不动的商店里；
//   2. F 是玩家默认的关店键，暂停期间必须放行，而且要能把暂停解掉，不能只关 UI；
//   3. 任何旁路 setPaused(false)（关设置页等）都不能在浮层还开着时把世界解冻。
// 本用例验：
//   A. 1280×800 桌面：F 开店 → paused=true、无暂停遮罩、body.paused；暂停下按 D 不走、怪坐标冻结 1.2s；
//      暂停下买药成功；再按 F → 关店且 paused=false，按 D 能走、怪重新开始动。
//   B. 390×844 竖屏（没有 F 键）：点画布左下「交互」开店 → paused=true；点浮层里的「关闭」→ paused=false。
//      满宽浮层盖住画布按钮是有意的（0.11.170），这里只断言两者口径一致。
//   C. 640×360 横屏：右侧窄浮层露出画布「交互」，这条点击链路走 collectDrops 的暂停门，
//      必须放行：再点一次就能关店并解冻。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame, waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";

// 进到第一张地图的城镇安全点，并给足金币（买药要 90）
async function enterTown(page) {
  await page.evaluate(() => window.__ONEKNIFE_E2E__.maps.load());
  await page.waitForFunction(() => window.__ONEKNIFE_E2E__.maps.ready, null, { timeout: 30000 });
  const entry = (await page.evaluate(() => window.__ONEKNIFE_E2E__.catalog()))[0];
  await page.evaluate((payload) => window.__ONEKNIFE_E2E__.testApi.loadMap(payload.id, payload.x, payload.y, true), {
    id: entry.id,
    x: entry.safePoint.x,
    y: entry.safePoint.y
  });
  await page.waitForTimeout(400);
  await page.evaluate(() => {
    const api = window.__ONEKNIFE_E2E__.testApi;
    api.state().player.gold = 500;
    api.renderAll();
  });
}

const probe = (page) =>
  page.evaluate(() => {
    const snapshot = window.__ONEKNIFE_E2E__.snapshot();
    const card = document.querySelector("#shopCard");
    const overlay = document.querySelector("#pauseOverlay");
    return {
      paused: window.__ONEKNIFE_E2E__.meta().paused,
      shopOpen: Boolean(window.__ONEKNIFE_E2E__.testApi.state().shopOpen),
      cardVisible: Boolean(card) && !card.classList.contains("hidden"),
      overlayHidden: Boolean(overlay) && overlay.classList.contains("hidden"),
      bodyPaused: document.body.classList.contains("paused"),
      x: Math.round(snapshot.player.x),
      y: Math.round(snapshot.player.y),
      potion: snapshot.player.potion,
      hp: Math.round(snapshot.player.hp),
      maxHp: snapshot.player.maxHp,
      potionText: document.querySelector("#shopPotionBtn")?.textContent || "",
      potionDisabled: Boolean(document.querySelector("#shopPotionBtn")?.disabled),
      gold: snapshot.player.gold,
      // 怪/召唤物的坐标串：世界停住时它必须逐字节不变
      entities: snapshot.entities.map((entity) => `${Math.round(entity.x)},${Math.round(entity.y)}`).join("|")
    };
  });

const waitShop = (page, open) =>
  page.waitForFunction(
    (want) => {
      const card = document.querySelector("#shopCard");
      return Boolean(card) && !card.classList.contains("hidden") === want;
    },
    open,
    { timeout: 15000 }
  );

// 按住方向键 600ms，返回玩家是否真的移动了
async function holdRight(page) {
  const before = await probe(page);
  await page.keyboard.down("d");
  await page.waitForTimeout(600);
  await page.keyboard.up("d");
  await page.waitForTimeout(100);
  const after = await probe(page);
  return { moved: before.x !== after.x || before.y !== after.y, before, after };
}

async function runDesktop(browser) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await enterGame(page, BASE_URL);
  await waitForDeferredCss(page);
  await enterTown(page);

  const idle = await probe(page);
  assert.equal(idle.paused, false, "A：进图后不该是暂停状态");

  await page.keyboard.press("f");
  await waitShop(page, true);
  await page.waitForTimeout(300);
  const opened = await probe(page);
  assert.equal(opened.paused, true, "A：商店打开后世界没有暂停（浮层后面还在挨打）");
  assert.equal(opened.overlayHidden, true, "A：商店打开时弹出了暂停遮罩，抢了商店的点击");
  assert.equal(opened.bodyPaused, true, "A：商店打开后动作栏没进入暂停态，玩家会点到“假按钮”");

  // 暂停期间：走不动、怪不动
  const frozen = await holdRight(page);
  assert.equal(frozen.moved, false, "A：商店打开时按 D 还在移动（世界没停住）");
  await page.waitForTimeout(1200);
  const later = await probe(page);
  assert.equal(later.entities, opened.entities, "A：商店打开 1.2s 后怪物标变了，世界还在跑");

  // 暂停期间：还能买药（点得动、扣钱、加药）
  const potionButton = page.locator('#shopGoods [data-buy="potion"]').first();
  await potionButton.click();
  await page.waitForTimeout(300);
  const bought = await probe(page);
  assert.ok(bought.gold < opened.gold, `A：暂停期间买药没扣钱（${opened.gold} → ${bought.gold}）`);
  assert.equal(bought.potion, opened.potion + 1, `A：暂停期间买药没加药（${opened.potion} → ${bought.potion}）`);
  assert.equal(bought.paused, true, "A：买完药就把暂停解掉了");

  // 0.11.174：暂停期间还能在店里直接喝药——刚买完就地补一口，不用「关店 → 按 Q → 再开店」。
  await page.evaluate(() => {
    const api = window.__ONEKNIFE_E2E__.testApi;
    api.state().player.hp = 100; // 压到低血量，保证喝药一定有效
    api.renderAll();
  });
  await page.waitForTimeout(200);
  const beforeDrink = await probe(page);
  assert.match(
    beforeDrink.potionText,
    new RegExp(`×${beforeDrink.potion}$`),
    `A：商店「喝药」按钮没显示药水数，实际「${beforeDrink.potionText}」`
  );
  await page.locator("#shopPotionBtn").click();
  await page.waitForTimeout(300);
  const drank = await probe(page);
  assert.equal(drank.potion, beforeDrink.potion - 1, `A：店里点「喝药」没扣药水（${beforeDrink.potion} → ${drank.potion}）`);
  assert.ok(drank.hp > beforeDrink.hp, `A：店里点「喝药」没回血（${beforeDrink.hp} → ${drank.hp}）`);
  assert.equal(drank.paused, true, "A：店里喝药把世界解冻了");
  assert.equal(drank.entities, beforeDrink.entities, "A：店里喝药时世界跑了（怪坐标变了）");
  // 喝药键 Q 在商店暂停下同样放行（手机上没键盘，桌面有）
  await page.keyboard.press("q");
  await page.waitForTimeout(300);
  const drankKey = await probe(page);
  assert.equal(drankKey.potion, drank.potion - 1, `A：商店开着时按 Q 没喝成药（${drank.potion} → ${drankKey.potion}）`);
  assert.equal(drankKey.paused, true, "A：按 Q 喝药把世界解冻了");

  // 旁路不能把世界解冻：技能面板（K）关掉时会 syncReadPanelPause() → setPaused(false)。
  // 商店还开着时这一下必须被拦住（0.11.171 在 setPaused 里加了不变量），否则世界在浮层后面跑起来。
  await page.keyboard.press("k");
  await page.waitForTimeout(200);
  await page.keyboard.press("k");
  await page.waitForTimeout(300);
  const bypass = await probe(page);
  assert.equal(bypass.shopOpen, true, "A：开技能面板把商店关掉了（不该）");
  assert.equal(bypass.paused, true, "A：关技能面板这一下把商店暂停解掉了，世界在浮层后面跑起来了");

  // F 关店 → 解冻 → 真的能动、怪真的动
  await page.keyboard.press("f");
  await waitShop(page, false);
  await page.waitForTimeout(300);
  const closed = await probe(page);
  assert.equal(closed.paused, false, "A：按 F 关店后世界仍暂停（永远冻住）");
  const resumed = await holdRight(page);
  assert.equal(resumed.moved, true, "A：关店后按 D 走不动（输入没恢复）");
  await page.waitForTimeout(1000);
  const resumedLater = await probe(page);
  assert.notEqual(resumedLater.entities, closed.entities, "A：关店 1s 后怪物标没变，世界没有恢复跑动");

  assert.equal(errors.length, 0, `A：页面报错 ${errors.join(" | ")}`);
  console.log(
    `[shop-pause] A 桌面 1280×800 OK：开店 paused=true/无遮罩，暂停下不动、怪冻结 1.2s、买药 ${opened.gold}→${bought.gold} 金币 ${opened.potion}→${bought.potion} 瓶、店里喝药 ${beforeDrink.potion}→${drankKey.potion} 瓶（HP ${beforeDrink.hp}→${drankKey.hp}）且世界仍冻结，F 关店后恢复走位与刷怪`
  );
  await context.close();
}

async function runPortrait(browser) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await enterGame(page, BASE_URL);
  await waitForDeferredCss(page);
  await enterTown(page);

  // 竖屏没有 F：用画布左下的「交互」开店
  await page.locator("#interactBtn").click();
  await waitShop(page, true);
  await page.waitForTimeout(300);
  const opened = await probe(page);
  assert.equal(opened.paused, true, "B：竖屏点「交互」开店后世界没暂停");
  assert.equal(opened.overlayHidden, true, "B：竖屏商店打开时弹了暂停遮罩");
  assert.equal(opened.cardVisible, true, "B：竖屏商店没显示出来");

  // 满宽浮层盖住画布左下的「交互」是有意的（0.11.170），所以竖屏关店走浮层里的「关闭」
  const covered = await page.evaluate(() => {
    const button = document.querySelector("#interactBtn").getBoundingClientRect();
    const card = document.querySelector("#shopCard").getBoundingClientRect();
    const hit = document.elementFromPoint(button.left + button.width / 2, button.top + button.height / 2);
    return {
      cardBottom: Math.round(card.bottom),
      buttonTop: Math.round(button.top),
      hitInCard: Boolean(hit) && Boolean(hit.closest("#shopCard"))
    };
  });
  assert.equal(covered.hitInCard, true, "B：竖屏浮层没盖住画布左下的「交互」按钮，与 0.11.170 的浮层口径不一致");
  await page.locator("#shopClose").click();
  await waitShop(page, false);
  await page.waitForTimeout(300);
  const closedByButton = await probe(page);
  assert.equal(closedByButton.paused, false, "B：点「关闭」后世界仍暂停");

  assert.equal(errors.length, 0, `B：页面报错 ${errors.join(" | ")}`);
  console.log(
    `[shop-pause] B 竖屏 390×844 OK：交互开店 paused=true，「关闭」解冻；浮层底 ${covered.cardBottom} 盖住画布按钮顶 ${covered.buttonTop}（0.11.170 口径）`
  );
  await context.close();
}

// C：横屏 640×360 是右侧窄浮层，画布左下的「交互」仍然露着——
// 这条点击链路走的是 collectDrops() 的暂停门，必须放行并真的关店解冻。
async function runLandscape(browser) {
  const context = await browser.newContext({ viewport: { width: 640, height: 360 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await enterGame(page, BASE_URL);
  await waitForDeferredCss(page);
  await enterTown(page);

  await page.locator("#interactBtn").click();
  await waitShop(page, true);
  await page.waitForTimeout(300);
  const opened = await probe(page);
  assert.equal(opened.paused, true, "C：横屏点「交互」开店后世界没暂停");
  const hit = await page.evaluate(() => {
    const button = document.querySelector("#interactBtn").getBoundingClientRect();
    return Boolean(document.elementFromPoint(button.left + button.width / 2, button.top + button.height / 2)?.closest?.("#interactBtn"));
  });
  assert.equal(hit, true, "C：横屏窄浮层下「交互」按钮被盖住，用例前提不成立");

  await page.locator("#interactBtn").click();
  await waitShop(page, false);
  await page.waitForTimeout(300);
  const closed = await probe(page);
  assert.equal(closed.paused, false, "C：横屏点「交互」关店后世界仍暂停（collectDrops 的暂停门没放行）");

  assert.equal(errors.length, 0, `C：页面报错 ${errors.join(" | ")}`);
  console.log("[shop-pause] C 横屏 640×360 OK：窄浮层下「交互」可点，开店 paused=true、再点关店解冻");
  await context.close();
}

// D：商店开着时从顶栏切难度——loadMap 会关闭商店，必须同步把 reason="shop" 的暂停交还给当前浮层/解冻。
// 旧实现只把 state.shopOpen 置 false：关掉难度面板后世界仍停在 paused=true、reason="shop"，
// 商店卡已经消失且暂停遮罩被 shop 豁免，玩家会看到“没有任何面板却完全走不动”的假死现场。
async function runDifficultySwitch(browser) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await enterGame(page, BASE_URL);
  await waitForDeferredCss(page);
  await enterTown(page);
  const ids = (await page.evaluate(() => window.__ONEKNIFE_E2E__.catalog())).map((map) => map.id).filter((id) => !id.startsWith("abyss"));
  await page.evaluate((mainIds) => {
    const api = window.__ONEKNIFE_E2E__;
    const st = api.testApi.state();
    st.mapProgress ||= {};
    for (const id of mainIds) {
      st.mapProgress[id] = { kills: 999, need: 999, bossDefeated: true, completed: true, rewardClaimed: true };
    }
    st.abyssBest = 10;
    st.abyssFloor = 0;
    st.difficulty = "normal";
    api.testApi.renderAll();
  }, ids);

  await page.keyboard.press("f");
  await waitShop(page, true);
  await page.waitForTimeout(250);
  const opened = await probe(page);
  assert.equal(opened.paused, true, "D：开店后世界没暂停");

  await page.locator("#difficultyBtn").click();
  await page.waitForFunction(() => !document.getElementById("difficultyModal").classList.contains("hidden"), null, {
    timeout: 10000
  });
  await page.waitForFunction(() => document.querySelectorAll("#difficultyList .skill-row").length === 3, null, {
    timeout: 15000
  });
  const ember = page.locator('#difficultyList [data-pick-difficulty="ember"]');
  assert.equal((await ember.textContent()).trim(), "切换", "D：烬火档应为可切换（百图已通关）");
  await ember.click();
  await page.waitForFunction(() => window.__ONEKNIFE_E2E__.testApi.state().difficulty === "ember", null, {
    timeout: 10000
  });
  const switched = await probe(page);
  assert.equal(switched.shopOpen, false, "D：切难度重建地图后商店应关闭");
  assert.equal(switched.cardVisible, false, "D：切难度后商店卡应隐藏");

  await page.locator("#difficultyModal [data-close-difficulty]").click();
  await page.waitForFunction(() => document.getElementById("difficultyModal").classList.contains("hidden"), null, {
    timeout: 10000
  });
  await page.waitForTimeout(300);
  const closed = await probe(page);
  assert.equal(closed.paused, false, "D：关掉难度面板后世界仍暂停（商店已关，reason=shop 没回收）");
  assert.equal(closed.bodyPaused, false, "D：关掉难度面板后 body.paused 仍挂着，动作栏还在禁用态");
  assert.equal(closed.overlayHidden, true, "D：半暂停态不该靠暂停遮罩掩盖（reason=shop 本就不显示遮罩）");
  const moved = await holdRight(page);
  assert.equal(moved.moved, true, "D：关掉难度面板后按 D 走不动，玩家被卡死");

  assert.equal(errors.length, 0, `D：页面报错 ${errors.join(" | ")}`);
  console.log("[shop-pause] D 商店内切难度 OK：商店关闭并回收 shop 暂停，关闭难度面板后世界恢复跑动");
  await context.close();
}

// E：商店开着再按 K 打开技能面板——面板压在商店上，顶层必须是只读面板而不是商店。
// 旧实现 syncReadPanelPause 在已暂停时不改 reason，reason 停在 "shop"：
//   按 Q 会穿透技能面板直接喝药（浪费药水）、按 F 会把面板底下的商店关掉。
// 现在打开面板时 reason 切到 panel，F / Q 都按面板拒绝；关掉面板后按 coveredPauseReason 落回 shop 仍暂停，
// 再按 F 才关店解冻。
async function runPanelOverShop(browser) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await enterGame(page, BASE_URL);
  await waitForDeferredCss(page);
  await enterTown(page);
  await page.evaluate(() => {
    const api = window.__ONEKNIFE_E2E__.testApi;
    api.state().player.hp = 100;
    api.renderAll();
  });
  await page.waitForTimeout(150);

  await page.keyboard.press("f");
  await waitShop(page, true);
  await page.waitForTimeout(250);
  const opened = await probe(page);
  assert.equal(opened.paused, true, "E：开店后世界没暂停");

  await page.keyboard.press("k");
  await page.waitForFunction(() => !document.getElementById("skillModal").classList.contains("hidden"), null, {
    timeout: 10000
  });
  await page.waitForTimeout(250);
  const stacked = await probe(page);
  assert.equal(stacked.shopOpen, true, "E：按 K 不该关掉底下的商店");

  await page.keyboard.press("q");
  await page.waitForTimeout(250);
  const afterQ = await probe(page);
  assert.equal(afterQ.potion, stacked.potion, `E：技能面板压在商店上时按 Q 穿透喝了药（${stacked.potion}→${afterQ.potion}）`);
  assert.equal(afterQ.paused, true, "E：按 Q 后暂停被意外解除");

  await page.keyboard.press("f");
  await page.waitForTimeout(300);
  const afterF = await probe(page);
  assert.equal(afterF.shopOpen, true, "E：技能面板压在商店上时按 F 把底下的商店关了（面板还开着）");
  assert.equal(afterF.paused, true, "E：按 F 后暂停被意外解除");

  await page.locator("#skillModal [data-close-modal]").click();
  await page.waitForFunction(() => document.getElementById("skillModal").classList.contains("hidden"), null, { timeout: 10000 });
  await page.waitForTimeout(250);
  const afterPanelClose = await probe(page);
  assert.equal(afterPanelClose.shopOpen, true, "E：关技能面板后商店应仍在");
  assert.equal(afterPanelClose.paused, true, "E：关技能面板后商店还开着，世界却解冻了");
  assert.equal(afterPanelClose.cardVisible, true, "E：关技能面板后商店卡消失了");

  await page.keyboard.press("f");
  await waitShop(page, false);
  await page.waitForTimeout(300);
  const afterShopClose = await probe(page);
  assert.equal(afterShopClose.paused, false, "E：关店后世界仍暂停");
  const moved = await holdRight(page);
  assert.equal(moved.moved, true, "E：关店后按 D 走不动");
  assert.equal(errors.length, 0, `E：页面报错 ${errors.join(" | ")}`);
  console.log("[shop-pause] E 技能面板压商店 OK：Q/F 不穿透面板，关面板后仍保持商店暂停，关店后恢复跑动");
  await context.close();
}

// F（0.11.563）：商店开着时点顶栏「重置」两段确认清档——旧 `endRun()` 只清模态名单与暂停，
// 没把 `#shopCard` 收起；`renderShopPanel()` 在 state=null 时直接 return，旧商店卡就一直留在职业选择页背后
// （1280×800 实测旧 0.11.562：`#shopCard` 仍 `display:block`、宽 328px，隔着 0.9 透明度的职业弹窗仍能读到
// 「城镇杂货商 / 买满药水 / 重铸」整列内容）。现 `endRun()` 拆局清单补隐藏 `#shopCard`。
async function runResetWithShop(browser) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await enterGame(page, BASE_URL);
  await waitForDeferredCss(page);
  await enterTown(page);

  await page.keyboard.press("f");
  await waitShop(page, true);
  await page.waitForTimeout(250);
  const opened = await probe(page);
  assert.equal(opened.paused, true, "F：开店后世界没暂停（用例前提不成立）");

  await page.locator("#resetBtn").click();
  await page.waitForFunction(() => document.querySelector("#resetBtn")?.classList.contains("confirming"), null, {
    timeout: 4000
  });
  await page.locator("#resetBtn").click();
  await page.waitForFunction(() => document.body.classList.contains("class-pending"), null, { timeout: 5000 });
  await page.waitForTimeout(400);
  const afterReset = await page.evaluate(() => {
    const card = document.getElementById("shopCard");
    return {
      cardHidden: card.classList.contains("hidden"),
      cardDisplay: getComputedStyle(card).display,
      classHidden: document.getElementById("classModal").classList.contains("hidden"),
      paused: document.body.classList.contains("paused"),
      save: localStorage.getItem("oneknife999-prototype-save-v4") || ""
    };
  });
  assert.equal(afterReset.classHidden, false, "F1 清档后应回到职业选择页");
  assert.equal(afterReset.cardHidden, true, "F2 商店开着时清档，旧商店卡必须立刻收起，不能留在职业选择页背后");
  assert.equal(afterReset.cardDisplay, "none", `F3 旧商店卡应 computed display=none，实际 ${afterReset.cardDisplay}`);
  assert.equal(afterReset.paused, false, "F4 清档回职业选择页后不能残留暂停态");
  assert.equal(afterReset.save, "", "F5 两段确认清档后存档应清空");

  await page.locator('[data-class="warrior"]').click();
  await page.waitForFunction(() => Boolean(window.__ONEKNIFE_E2E__?.snapshot()?.player), null, { timeout: 20000 });
  await page.waitForTimeout(250);
  const afterStart = await page.evaluate(() => {
    const card = document.getElementById("shopCard");
    return {
      cardHidden: card.classList.contains("hidden"),
      cardDisplay: getComputedStyle(card).display,
      shopOpen: Boolean(window.__ONEKNIFE_E2E__.testApi.state()?.shopOpen)
    };
  });
  assert.equal(afterStart.shopOpen, false, "F6 新开档商店应为关");
  assert.equal(afterStart.cardHidden, true, "F7 新开档后旧商店卡不能复活");
  assert.equal(afterStart.cardDisplay, "none", `F8 新开档后旧商店卡仍可见：${afterStart.cardDisplay}`);
  assert.equal(errors.length, 0, `F：页面报错 ${errors.join(" | ")}`);
  console.log("[shop-pause] F 商店内重置清档 OK：旧商店卡立刻收起，职业选择页与新开档均不残留");
  await context.close();
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  await runDesktop(browser);
  await runPortrait(browser);
  await runLandscape(browser);
  await runDifficultySwitch(browser);
  await runPanelOverShop(browser);
  await runResetWithShop(browser);
  await browser.close();
  console.log(JSON.stringify({ ok: true }, null, 2));
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
