// 0.11.534 回归：改键后所有可见按键提示必须同步（不能残留默认 F / X / T / Q）。
//
// 背景：0.11.532/0.11.533 把图鉴 / 设置 / 暂停接成可改键动作，但画布交互键键帽、商店提示、
// 引导横幅、暂停退路 Toast 等仍写死默认键位。改键后玩家会看到「按 F 关闭」却按了没反应。
// 本用例在真实页面里把拾取 / 普攻 / 前往出口 / 药水分别改绑 G / V / Y / E，再逐项验：
//   ① 画布交互键键帽与 title 跟随拾取键 G；底部操作提示同步 V / G / Y；
//   ② 引导横幅第 2 / 3 步文字同步普攻 V 与拾取 G；
//   ③ 商店提示「按 G 关闭」、关闭按钮 title、喝药 title（E）同步，旧键 F 不再开店；
//   ④ 商店开着按攻击键（V）被拒的退路提示写「按 Esc 或按 G」；
//   ⑤ 新键 G 能关店，世界恢复。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame, waitForDeferredCss } = require("./game-entry.cjs");
const payload = require("../saves/mage-100-complete.json");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";

function makeSave() {
  const save = JSON.parse(JSON.stringify(payload));
  save.currentMapId = "ash_outskirts";
  save.abyssFloor = 0;
  save.difficulty = "normal";
  save.player.x = 300;
  save.player.y = 1080;
  save.player.guideStep = 99;
  return save;
}

const modalOpen = (page, id) => page.evaluate((modalId) => !document.getElementById(modalId).classList.contains("hidden"), id);
const waitModal = (page, id, want, label) =>
  page
    .waitForFunction(
      ({ modalId, expected }) => !document.getElementById(modalId).classList.contains("hidden") === expected,
      { modalId: id, expected: want },
      { timeout: 4000 }
    )
    .catch(() => {
      throw new Error(`${label}：${id} 没有按预期${want ? "打开" : "关闭"}`);
    });
const waitPaused = (page, want, label) =>
  page
    .waitForFunction((expected) => window.__ONEKNIFE_E2E__.meta().paused === expected, want, { timeout: 4000 })
    .catch(() => {
      throw new Error(`${label}：世界暂停态没有变成 ${want}`);
    });

async function rebind(page, action, key, expectedLabel) {
  await page.locator(`[data-keybind-action="${action}"]`).click();
  await page.waitForFunction(
    (target) => (document.querySelector(`[data-keybind-action="${target}"]`)?.textContent || "").includes("任意键"),
    action,
    { timeout: 4000 }
  );
  await page.keyboard.press(key);
  await page
    .waitForFunction(
      ({ target, label }) => (document.querySelector(`[data-keybind-action="${target}"]`)?.textContent || "").trim() === label,
      { target: action, label: expectedLabel },
      { timeout: 4000 }
    )
    .catch(() => {
      throw new Error(`改键 ${action} → ${expectedLabel} 后设置面板键位格没有更新`);
    });
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const save = makeSave();
    await context.addInitScript(
      ({ key, value }) => {
        if (sessionStorage.getItem("__keybindHintsSeeded")) return;
        localStorage.removeItem("oneknife999-keybinds-v1");
        localStorage.setItem(key, JSON.stringify(value));
        sessionStorage.setItem("__keybindHintsSeeded", "1");
      },
      { key: SAVE_KEY, value: save }
    );
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await enterGame(page, BASE_URL);
    await waitForDeferredCss(page);
    await page.waitForFunction(() => document.documentElement.dataset.hudPanels === "1", null, { timeout: 15000 });

    // 默认键位先核对一遍，确认下面的变化确实来自改键。
    assert.equal((await page.locator("#interactBtn b").textContent()).trim(), "F", "默认交互键键帽应为 F");
    assert.match(await page.locator("#interactBtn").getAttribute("title"), /快捷键 F/, "默认交互键 title 应写 F");
    // 0.11.535：先固定无目标态并渲染一遍，确保后面的断言打到「已有缓存」的 HUD 区块。
    await page.evaluate(() => {
      const state = window.__ONEKNIFE_E2E__.modules.runtime.state;
      state.player.targetId = null;
      state.player.autoAttackId = null;
      window.__ONEKNIFE_E2E__.testApi.renderAll();
    });
    await page
      .waitForFunction(() => (document.querySelector("#targetHint")?.textContent || "").includes("按 X 攻击"), null, { timeout: 5000 })
      .catch(async () => {
        throw new Error(`默认无目标提示未就绪：${await page.locator("#targetHint").textContent()}`);
      });

    // ① 设置面板改绑拾取 G / 普攻 V / 前往出口 Y / 药水 E。
    await page.keyboard.press("o");
    await waitModal(page, "settingsModal", true, "按 O 开设置");
    await waitPaused(page, true, "设置暂停");
    await rebind(page, "pickup", "g", "G");
    await rebind(page, "attack", "v", "V");
    await rebind(page, "travel", "y", "Y");
    await rebind(page, "potion", "e", "E");
    await page.keyboard.press("Escape");
    await waitModal(page, "settingsModal", false, "改键后 Esc 关设置");
    await waitPaused(page, false, "关设置恢复");

    // ① 画布交互键键帽 / title 与底部操作提示都换成新键。
    await page
      .waitForFunction(() => (document.querySelector("#interactBtn b")?.textContent || "").trim() === "G", null, { timeout: 4000 })
      .catch(() => {
        throw new Error("拾取改绑 G 后 #interactBtn 键帽没有变成 G");
      });
    const interactTitle = await page.locator("#interactBtn").getAttribute("title");
    assert.match(interactTitle, /快捷键 G/, `交互键 title 没同步 G，实际「${interactTitle}」`);
    await page
      .waitForFunction(
        () => {
          const text = document.querySelector("#combatHint")?.textContent || "";
          return text.includes("V 普攻") && text.includes("G 拾取") && text.includes("Y 换图");
        },
        null,
        { timeout: 4000 }
      )
      .catch(async () => {
        throw new Error(`底部操作提示没同步新键：${await page.locator("#combatHint").textContent()}`);
      });
    // ①b 0.11.535：写入 panelChanged 缓存的 HUD 区块也必须随改键刷新，不能停在旧键。
    await page
      .waitForFunction(
        () => {
          const text = (selector) => document.querySelector(selector)?.textContent || "";
          return (
            text("#potionKey").trim() === "E" && text("#targetHint").includes("按 V") && text("#mapDynamics").includes("G 搜寻秘藏补给箱")
          );
        },
        null,
        { timeout: 5000 }
      )
      .catch(async () => {
        throw new Error(
          `改键后缓存 HUD 区块未刷新：${JSON.stringify(
            await page.evaluate(() => ({
              potionKey: document.querySelector("#potionKey")?.textContent,
              targetHint: document.querySelector("#targetHint")?.textContent,
              mapDynamics: document.querySelector("#mapDynamics")?.textContent
            }))
          )}`
        );
      });

    // ② 引导横幅第 2 / 3 步文字跟随新键（真渲染里读取）。
    await page.evaluate(() => {
      const state = window.__ONEKNIFE_E2E__.modules.runtime.state;
      state.player.guideStep = 2;
      window.__ONEKNIFE_E2E__.testApi.renderAll();
    });
    await page
      .waitForFunction(() => (document.querySelector("#guideText")?.textContent || "").includes("按 V 普攻"), null, { timeout: 5000 })
      .catch(async () => {
        throw new Error(`引导第 2 步未同步普攻键 V：${await page.locator("#guideText").textContent()}`);
      });
    await page.evaluate(() => {
      const state = window.__ONEKNIFE_E2E__.modules.runtime.state;
      state.player.guideStep = 3;
      window.__ONEKNIFE_E2E__.testApi.renderAll();
    });
    await page
      .waitForFunction(() => (document.querySelector("#guideText")?.textContent || "").includes("装备按 G"), null, { timeout: 5000 })
      .catch(async () => {
        throw new Error(`引导第 3 步未同步拾取键 G：${await page.locator("#guideText").textContent()}`);
      });
    await page.evaluate(() => {
      const state = window.__ONEKNIFE_E2E__.modules.runtime.state;
      state.player.guideStep = 99;
      window.__ONEKNIFE_E2E__.testApi.renderAll();
    });

    // ③ 旧键 F 不再能开店；新键 G 能开店，且商店内三处提示全部同步。
    await page.keyboard.press("f");
    await page.waitForTimeout(250);
    assert.equal(await modalOpen(page, "shopCard"), false, "拾取改绑 G 后旧键 F 仍把商店打开了");
    await page.keyboard.press("g");
    await page.waitForFunction(() => !document.getElementById("shopCard")?.classList.contains("hidden"), null, { timeout: 8000 });
    await waitPaused(page, true, "按 G 开店暂停");
    await page
      .waitForFunction(() => (document.querySelector("#shopTip")?.textContent || "").includes("按 G 关闭"), null, { timeout: 5000 })
      .catch(async () => {
        throw new Error(`商店提示未同步 G：${await page.locator("#shopTip").textContent()}`);
      });
    const closeTitle = await page.locator("#shopClose").getAttribute("title");
    assert.match(closeTitle, /（G）/, `商店关闭按钮 title 未同步 G，实际「${closeTitle}」`);
    const potionTitle = await page.locator("#shopPotionBtn").getAttribute("title");
    assert.match(potionTitle, /（E）/, `商店喝药按钮 title 未同步 E，实际「${potionTitle}」`);

    // ④ 商店开着按攻击键 V 被拒：退路提示里的关店键必须也是 G。
    await page.keyboard.press("v");
    await page
      .waitForFunction(
        () => {
          const text = document.querySelector("#toast")?.textContent || "";
          return text.includes("商店开着") && text.includes("按 G");
        },
        null,
        { timeout: 12000 }
      )
      .catch(async () => {
        throw new Error(`商店暂停提示未同步 G：${await page.locator("#toast").textContent()}`);
      });

    // ⑤ 新键 G 也能直接关店并恢复世界。
    await page.keyboard.press("g");
    await page.waitForFunction(() => document.getElementById("shopCard")?.classList.contains("hidden"), null, { timeout: 4000 });
    await waitPaused(page, false, "按 G 关店恢复");

    // ⑥ 0.11.535：换一份未完成深层的存档重新进入（键位保留上一步的 G/V/Y/E），
    // 再改前往出口键 Y→Z，目标卡 / 地图动态 / 区域导航必须一起刷新，不能停在 Y。
    const abyssSave = makeSave();
    abyssSave.currentMapId = "abyss-F2";
    abyssSave.abyssFloor = 2;
    abyssSave.abyssBest = 2;
    abyssSave.player.x = 240;
    abyssSave.player.y = 705;
    abyssSave.mapProgress = abyssSave.mapProgress || {};
    abyssSave.mapProgress["abyss-F2"] = {
      kills: 0,
      need: 5,
      bossDefeated: false,
      completed: false,
      rewardClaimed: false,
      completionAnnounced: false,
      resourceClaimed: false,
      siteClaimed: false,
      killAnnounced: false
    };
    await page.evaluate(({ key, value }) => localStorage.setItem(key, JSON.stringify(value)), { key: SAVE_KEY, value: abyssSave });
    await enterGame(page, BASE_URL);
    await waitForDeferredCss(page);
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot()?.currentMapId === "abyss-F2", null, { timeout: 8000 });
    await page.waitForFunction(() => (document.querySelector(".region-tip")?.textContent || "").includes("第 2 层"), null, {
      timeout: 8000
    });
    await page.waitForFunction(() => (document.querySelector("#questChainTitle")?.textContent || "").includes("无尽深层"), null, {
      timeout: 8000
    });
    await page.keyboard.press("o");
    await waitModal(page, "settingsModal", true, "深层按 O 开设置");
    await waitPaused(page, true, "深层设置暂停");
    await rebind(page, "travel", "z", "Z");
    await page.keyboard.press("Escape");
    await waitModal(page, "settingsModal", false, "深层改键后 Esc 关设置");
    await waitPaused(page, false, "深层关设置恢复");
    await page
      .waitForFunction(
        () => {
          const text = (selector) => document.querySelector(selector)?.textContent || "";
          return (
            text("#questDescription").includes("按 Z 深入第 3 层") &&
            text("#mapObjectiveChecks").includes("卡/按Z") &&
            text("#mapDynamics").includes("完成目标后卡/按Z") &&
            text("#regionList").includes("完成目标后卡/按Z")
          );
        },
        null,
        { timeout: 8000 }
      )
      .catch(async () => {
        throw new Error(
          `深层未完成态改键后缓存区块未刷新：${JSON.stringify(
            await page.evaluate(() => ({
              questDescription: document.querySelector("#questDescription")?.textContent,
              objectiveChecks: document.querySelector("#mapObjectiveChecks")?.textContent,
              dynamics: document.querySelector("#mapDynamics")?.textContent,
              region: document.querySelector("#regionList")?.textContent
            }))
          )}`
        );
      });

    // ⑦ 已清层后五块 HUD 都带「卡/按 travel」，再改键 Z→U 必须整组同步（含目标栏与任务链）。
    await page.evaluate(() => {
      const api = window.__ONEKNIFE_E2E__;
      const progress = api.modules.runtime.mapProgress("abyss-F2");
      progress.kills = progress.need;
      progress.bossDefeated = true;
      progress.completed = true;
      api.testApi.renderAll();
    });
    await page
      .waitForFunction(
        () => {
          const text = (selector) => document.querySelector(selector)?.textContent || "";
          return (
            text("#targetHint").includes("卡/按Z") &&
            text("#questChainList").includes("卡/按Z") &&
            text("#mapObjectiveChecks").includes("卡/按Z") &&
            text("#mapDynamics").includes("卡/按Z") &&
            text("#regionList").includes("卡/按Z")
          );
        },
        null,
        { timeout: 8000 }
      )
      .catch(async () => {
        throw new Error(
          `深层清层态未显示 Z：${JSON.stringify(
            await page.evaluate(() => ({
              targetHint: document.querySelector("#targetHint")?.textContent,
              questChain: document.querySelector("#questChainList")?.textContent,
              objectiveChecks: document.querySelector("#mapObjectiveChecks")?.textContent,
              dynamics: document.querySelector("#mapDynamics")?.textContent,
              region: document.querySelector("#regionList")?.textContent
            }))
          )}`
        );
      });
    await page.keyboard.press("o");
    await waitModal(page, "settingsModal", true, "深层清层态按 O 开设置");
    await waitPaused(page, true, "深层清层态设置暂停");
    await rebind(page, "travel", "u", "U");
    await page.keyboard.press("Escape");
    await waitModal(page, "settingsModal", false, "深层清层态改键后 Esc 关设置");
    await waitPaused(page, false, "深层清层态关设置恢复");
    await page
      .waitForFunction(
        () => {
          const text = (selector) => document.querySelector(selector)?.textContent || "";
          return (
            text("#targetHint").includes("卡/按U") &&
            text("#mapObjectiveChecks").includes("卡/按U") &&
            text("#mapObjectiveText").includes("按 U 继续深入") &&
            text("#mapDynamics").includes("卡/按U") &&
            text("#regionList").includes("卡/按U") &&
            text("#questChainList").includes("卡/按U")
          );
        },
        null,
        { timeout: 8000 }
      )
      .catch(async () => {
        throw new Error(
          `深层清层态改键后缓存区块未刷新：${JSON.stringify(
            await page.evaluate(() => ({
              targetHint: document.querySelector("#targetHint")?.textContent,
              objectiveChecks: document.querySelector("#mapObjectiveChecks")?.textContent,
              objectiveText: document.querySelector("#mapObjectiveText")?.textContent,
              dynamics: document.querySelector("#mapDynamics")?.textContent,
              region: document.querySelector("#regionList")?.textContent,
              questChain: document.querySelector("#questChainList")?.textContent
            }))
          )}`
        );
      });

    // ⑧ 0.11.536：场上没有敌人时按普攻键，提示必须指向真正的普攻键（当前 V），
    // 不能残留早已不存在的「按 Space 搜索」——空格是保留键，按下不会触发任何动作。
    await page.evaluate(() => {
      const state = window.__ONEKNIFE_E2E__.modules.runtime.state;
      for (const entity of state.entities) {
        if (!entity.friendly && !entity.npc) entity.alive = false;
      }
      state.player.targetId = null;
      state.player.autoAttackId = null;
    });
    await page.keyboard.press("v");
    await page
      .waitForFunction(() => (document.querySelector("#toast")?.textContent || "").includes("附近没有可攻击目标"), null, {
        timeout: 15000
      })
      .catch(async () => {
        throw new Error(`无目标提示未出现：${await page.locator("#toast").textContent()}`);
      });
    const noTargetToast = (await page.locator("#toast").textContent()).trim();
    assert.ok(!/Space/i.test(noTargetToast), `无目标提示仍误导按 Space 搜索：「${noTargetToast}」`);
    assert.ok(noTargetToast.includes("按 V 攻击"), `无目标提示未同步普攻键 V：「${noTargetToast}」`);

    assert.equal(errors.length, 0, `页面报错：${errors.join(" | ")}`);
    console.log(
      "ui-keybind-hints: PASS 改键 G/V/Y/E 后交互键帽、操作提示、引导横幅、商店三提示、暂停退路 Toast、无目标 Toast，以及深层五块缓存 HUD 全部同步"
    );
    await context.close();
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error?.stack || error);
  process.exit(1);
});
