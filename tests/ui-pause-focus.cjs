// 0.11.476：暂停时焦点交给遮罩。
// 0.11.477：遮罩里补「继续游戏」按钮（焦点落它，看得见焦点环），并把 Tab 圈在「继续键 + 顶栏」。
// 注意本作的口径：**Esc 只恢复、不暂停**（input.js 里 Esc = 关面板 + setPaused(false)），
// 暂停入口是画布上的「Ⅱ暂停」按钮（click / 键盘 Enter）。
// 契约：
//   1) 焦点在「F 交互」时点暂停 → 焦点自动进 #pauseOverlay 里的「继续游戏」（Enter 直接继续）；
//   2) 暂停中按 Tab 只在「遮罩 + 顶栏」里循环，绝不落到暂停时被拒绝的动作条/区域列表上；
//   3) Esc 继续 → 焦点还回暂停前的「F 交互」，世界恢复跑动。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame, waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";

const snapshot = (page) =>
  page.evaluate(() => {
    const el = document.activeElement;
    const overlay = document.getElementById("pauseOverlay");
    const top = document.querySelector(".top-actions");
    return {
      id: el?.id || "",
      cls: (el?.className || "").toString(),
      text: (el?.textContent || "").trim().slice(0, 8),
      inOverlay: Boolean(overlay?.contains(el)),
      inTop: Boolean(top?.contains(el)),
      deadZone: Boolean(el?.closest?.(".action-bar, .side-panel")),
      paused: document.body.classList.contains("paused"),
      overlayHidden: Boolean(overlay?.classList.contains("hidden")),
      shopOpen: Boolean(document.getElementById("shopCard") && !document.getElementById("shopCard").classList.contains("hidden"))
    };
  });

async function main() {
  const browser = await chromium.launch(browserLaunchOptions());
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: "block" });
  const save = JSON.parse(JSON.stringify(require("../saves/mage-100-complete.json")));
  save.currentMapId = "ash_outskirts";
  save.abyssFloor = 0;
  save.difficulty = "normal";
  save.player.x = 300;
  save.player.y = 1080;
  save.player.hp = save.player.maxHp;
  await context.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)), { key: SAVE_KEY, save });
  const page = await context.newPage();
  await enterGame(page, BASE_URL);
  await waitForDeferredCss(page);
  await page.waitForTimeout(400);
  // 0.11.472 起焦点陷阱是懒包：玩家第一次动手才装。这里显式「动一次手」并等装配完成，
  // 否则下面全用 evaluate 触发，陷阱根本没装，Tab 会漏到后台按钮上（会误判成缺陷）。
  await page.evaluate(() => window.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })));
  await page.waitForFunction(() => window.__modalFocusInstalled === true, null, { timeout: 5000 });
  await page.waitForTimeout(200);

  // 先把焦点放到画布上的「F 交互」键，再点「Ⅱ暂停」——模拟键盘用户在战斗中暂停。
  await page.evaluate(() => document.getElementById("interactBtn")?.focus());
  const before = await snapshot(page);

  await page.evaluate(() => document.getElementById("pauseBtn")?.click());
  await page.waitForTimeout(250);
  const paused = await snapshot(page);

  // 暂停中一路 Tab：每一步都必须是「继续键」或顶栏，绝不能再落进动作条/区域列表。
  const walk = [paused];
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press("Tab");
    await page.waitForTimeout(60);
    walk.push(await snapshot(page));
  }
  // Shift+Tab 反向：往回一格，仍须在圈内。
  await page.keyboard.press("Shift+Tab");
  await page.waitForTimeout(60);
  const back = await snapshot(page);

  // 回到「继续游戏」再按 Enter 继续。
  await page.evaluate(() => document.querySelector(".pause-resume")?.focus());
  await page.keyboard.press("Enter");
  await page.waitForTimeout(250);
  const resumed = await snapshot(page);

  await browser.close();

  assert.equal(before.id, "interactBtn", `准备阶段焦点没到交互键，实际「${before.id}」`);
  assert.ok(paused.paused, "点暂停按钮后 body 没进 paused 态");
  assert.ok(paused.inOverlay, `暂停后焦点应进遮罩，实际「${paused.id}」`);
  assert.equal(paused.cls, "pause-resume", `暂停后焦点应落在「继续游戏」按钮上，实际「${paused.id}/${paused.cls}」`);

  const stray = walk.filter((item) => !item.inOverlay && !item.inTop);
  assert.equal(stray.length, 0, `暂停中 Tab 漏出作用域：${stray.map((i) => `${i.id || i.cls}(${i.text})`).join(" / ")}`);
  const dead = walk.filter((item) => item.deadZone);
  assert.equal(dead.length, 0, `暂停中 Tab 落进了暂停时不生效的区域：${dead.map((i) => i.id || i.cls).join(" / ")}`);
  const seen = walk.map((item) => item.id || item.cls);
  assert.ok(seen.filter((s) => s === "pause-resume").length >= 2, `Tab 序列没有绕回「继续游戏」，实际：${seen.join(" → ")}`);
  assert.ok(back.inOverlay || back.inTop, `Shift+Tab 反向漏出作用域，实际「${back.id || back.cls}」`);

  assert.ok(!resumed.paused, "按 Enter 没继续游戏");
  // 0.11.477：Enter 只许继续，不许顺手触发一次游戏动作（实测会在城里直接开商店，把玩家再暂停回去）。
  assert.ok(!resumed.shopOpen, "按 Enter 继续时顺手把商店打开了：按键冒泡没拦住");
  assert.equal(resumed.id, "interactBtn", `继续后焦点应还回交互键，实际「${resumed.id}」`);
  assert.ok(resumed.overlayHidden, "继续后遮罩应隐藏");
  console.log(`PASS 暂停焦点：焦点进「继续游戏」；Tab 圈内 ${seen.slice(0, 6).join("→")}… 无死站；Enter 继续后还回 F 交互`);
}

main().catch((error) => {
  console.error(error?.stack || error);
  process.exit(1);
});
