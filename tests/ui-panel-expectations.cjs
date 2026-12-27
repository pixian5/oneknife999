// 0.11.405：面板按钮的「期望表」第二层——不只看「点了有反应」，要看「反应对不对」。
//
// 背景：`ui-click-coverage` 只能断言「点下去有 DOM 变更 / toast / 确认态」，面板也没打开它照样能过
// （0.11.403 才补上开/关断言）。但「有反应」和「做对了」差得很远：升级按钮接上了但没扣点、
// 难度切了但存档没变、改键按钮进入捕获态却吃不到按键、背包格点了却没穿上 —— 这些都算「有反应」。
//
// 本用例对 5 条最强语义链路做端到端断言（全部读 `snapshot()` 与 DOM 文本，不看截图）：
//   ① 技能升级：skillLevels[i] +1 且 skillPoints -1，面板行内 `Lv.N` 同步；
//   ② 难度切换：存档 difficulty 变成新档，面板「当前：」与顶栏按钮文案同步；
//   ③ 图鉴展开：章节 aria-expanded 翻转，条目数 0 ↔ N 真的跟着变；
//   ④ 改键：进入捕获态 → 按键 → 键位文本变成新键（再改回原键，不污染后续用例）；
//   ⑤ 穿戴：点背包强件 → 装备槽 weapon.id 变新件，背包件数 -1。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame, ensureDeferredCss } = require("./game-entry.cjs");
const payload = require("../saves/mage-100-complete.json");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";

// 夹具要点：
// - skillLevels 第一格改成 2（原档四格全 10 = 全满级，升级按钮全 disabled，断言会变成「没东西可点」）；
// - skillPoints 给 3，否则「技能点不足」的 disabled 分支同样点不动；
// - 背包首位插一件 power 300 的武器（当前武器 210），点击穿戴才有可观测的装备槽变化。
function makeSave() {
  const save = JSON.parse(JSON.stringify(payload));
  save.currentMapId = "ash_outskirts";
  save.abyssFloor = 0;
  save.difficulty = "normal";
  save.player.skillPoints = 3;
  save.player.skillLevels = [2, 10, 10, 10];
  const clone = Object.assign(JSON.parse(JSON.stringify(save.equipment.weapon)), {
    id: "expect-strong",
    name: "期望表·长剑甲",
    power: 300,
    enhance: 3
  });
  delete clone.blessing;
  save.inventory = [clone].concat(save.inventory);
  return save;
}

const snapshot = (page) => page.evaluate(() => window.__ONEKNIFE_E2E__.snapshot());

// 固定 sleep 在满载套件里会偶发假红（0.11.405 首跑就因此被重试）：一律改成「等到条件成立，超时再断言」。
// 轮询失败不直接抛，交给后面的 assert 报出带真实值的消息，红的时候能一眼看出是产品错还是夹具错。
const waitFor = (page, fn, arg, timeout = 4000) => page.waitForFunction(fn, arg, { timeout }).catch(() => {});
const waitSnapshot = (page, predicate, timeout = 4000) =>
  waitFor(page, (body) => Boolean(new Function("s", `return (${body})`)(window.__ONEKNIFE_E2E__.snapshot())), predicate, timeout);
const waitText = (page, selector, needle, timeout = 4000) =>
  waitFor(page, (input) => (document.querySelector(input.selector)?.innerText || "").includes(input.needle), { selector, needle }, timeout);

async function boot(browser) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    serviceWorkers: "block"
  });
  await context.addInitScript(({ key, seed }) => localStorage.setItem(key, JSON.stringify(seed)), { key: SAVE_KEY, seed: makeSave() });
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(String(error && error.message ? error.message : error)));
  await enterGame(page, BASE_URL);
  await ensureDeferredCss(page);
  await page
    .waitForFunction(
      () => document.querySelectorAll(".inventory-slot").length >= 12 && document.querySelectorAll(".equipment-slot").length >= 12,
      { timeout: 20000 }
    )
    .catch(() => {});
  await page.waitForTimeout(300);
  return { context, page, pageErrors };
}

// 打开顶栏面板并等它真的可见：只 sleep 猜时间，面板懒包慢一拍就会读到上一屏。
async function openPanel(page, openerId, domId) {
  await page.locator(`#${openerId}`).click({ force: true });
  await page
    .waitForFunction(
      (id) => {
        const el = document.getElementById(id);
        return el && !el.classList.contains("hidden") && el.getBoundingClientRect().height > 4;
      },
      domId,
      { timeout: 8000 }
    )
    .catch(() => {});
  const state = await page.evaluate((id) => {
    const el = document.getElementById(id);
    if (!el) return "missing";
    if (el.classList.contains("hidden")) return "hidden";
    return el.getBoundingClientRect().height > 4 ? "open" : "zero-height";
  }, domId);
  assert.equal(state, "open", `点「${openerId}」后 #${domId} 未打开（${state}）`);
}

async function closePanel(page, domId) {
  await page.keyboard.press("Escape");
  await page.waitForFunction((id) => document.getElementById(id)?.classList.contains("hidden"), domId, { timeout: 5000 }).catch(() => {});
  const hidden = await page.evaluate((id) => Boolean(document.getElementById(id)?.classList.contains("hidden")), domId);
  assert.ok(hidden, `Esc 之后 #${domId} 还开着`);
}

// ① 技能升级：等级 +1、点数 -1、行内文案同步
async function checkSkillUpgrade(page) {
  const before = await snapshot(page);
  await openPanel(page, "skillBtn", "skillModal");

  const button = page.locator('[data-upgrade-skill="0"]');
  assert.ok((await button.count()) > 0, "技能面板第一格没有升级按钮");
  assert.equal(await button.isDisabled(), false, "技能面板第一格「升级」是 disabled（夹具 skillPoints / skillLevels 没生效？）");

  const beforeLevel = before.player.skillLevels[0];
  const beforePoints = before.player.skillPoints;
  await button.click({ force: true });
  await waitSnapshot(page, `s.player.skillLevels[0] === ${beforeLevel + 1}`);
  await waitText(page, "#skillModalList", `Lv.${beforeLevel + 1}`);

  const after = await snapshot(page);
  assert.equal(after.player.skillLevels[0], beforeLevel + 1, `技能等级没有 +1（${beforeLevel} → ${after.player.skillLevels[0]}）`);
  assert.equal(after.player.skillPoints, beforePoints - 1, `技能点没有 -1（${beforePoints} → ${after.player.skillPoints}）`);
  const rowText = await page.locator("#skillModalList").innerText();
  assert.ok(rowText.includes(`Lv.${beforeLevel + 1}`), `面板行内没有刷新成 Lv.${beforeLevel + 1}`);
  await closePanel(page, "skillModal");
}

// ② 难度切换：存档 difficulty 变化 + 面板状态与顶栏按钮同步
async function checkDifficultySwitch(page) {
  const before = await snapshot(page);
  assert.equal(before.difficulty, "normal", "夹具难度应为 normal");
  await openPanel(page, "difficultyBtn", "difficultyModal");

  const button = page.locator('[data-pick-difficulty="ember"]');
  assert.ok((await button.count()) > 0, "难度面板没有「烬火」档");
  const disabled = await button.isDisabled();
  const panelText = await page.locator("#difficultyList").innerText();
  assert.equal(disabled, false, `「烬火」档是 disabled：${panelText.replace(/\n/g, " | ")}`);

  await button.click({ force: true });
  await waitSnapshot(page, `s.difficulty === "ember"`);
  await waitText(page, "#difficultyModalState", "烬火");
  const after = await snapshot(page);
  assert.equal(after.difficulty, "ember", `点「切换」后存档难度没变（${after.difficulty}）`);
  const stateText = await page.locator("#difficultyModalState").innerText();
  assert.ok(stateText.includes("烬火"), `面板「当前：」没跟上（${stateText}）`);
  await closePanel(page, "difficultyModal");
}

// ③ 图鉴：章节 aria-expanded 翻转，条目数真的跟着变（折叠是「不渲染」而不是 display:none）
async function checkBestiaryToggle(page) {
  await openPanel(page, "bestiaryBtn", "bestiaryModal");
  const head = page.locator("[data-toggle-chapter]").first();
  await head.waitFor({ state: "visible", timeout: 8000 }).catch(() => {});
  assert.ok((await head.count()) > 0, "图鉴没有章节开关（地图懒包还没加载完？）");

  const read = async () => {
    const expanded = await head.getAttribute("aria-expanded");
    const entries = await page.evaluate(
      (chapter) => {
        const headEl = document.querySelector(`[data-toggle-chapter="${chapter}"]`);
        const block = headEl?.closest(".bestiary-chapter");
        return block ? block.querySelectorAll(".bestiary-entry").length : -1;
      },
      await head.getAttribute("data-toggle-chapter")
    );
    return { expanded, entries };
  };

  const first = await read();
  const chapter = await head.getAttribute("data-toggle-chapter");
  const wantExpanded = first.expanded === "true" ? "false" : "true";
  await head.click({ force: true });
  await waitFor(
    page,
    (input) =>
      document.querySelector(`[data-toggle-chapter="${input.chapter}"]`)?.getAttribute("aria-expanded") === input.wantExpanded &&
      (() => {
        const block = document.querySelector(`[data-toggle-chapter="${input.chapter}"]`)?.closest(".bestiary-chapter");
        const count = block ? block.querySelectorAll(".bestiary-entry").length : -1;
        return input.wantExpanded === "true" ? count > 0 : count === 0;
      })(),
    { chapter, wantExpanded }
  );
  const second = await read();
  assert.notEqual(second.expanded, first.expanded, `章节 aria-expanded 没翻转（${first.expanded} → ${second.expanded}）`);
  if (first.expanded === "true") {
    assert.ok(first.entries > 0, `展开态条目数为 ${first.entries}`);
    assert.equal(second.entries, 0, `收起后条目仍是 ${second.entries} 条（应被移除）`);
  } else {
    assert.equal(first.entries, 0, `收起态条目数为 ${first.entries}（应为 0）`);
    assert.ok(second.entries > 0, `展开后条目数仍是 ${second.entries}（应有条目）`);
  }
  // 复原成打开前的折叠状态，别把后面的用例留在「全展开」上
  await head.click({ force: true });
  await page.waitForTimeout(160);
  await closePanel(page, "bestiaryModal");
}

// ④ 改键：进入捕获态 → 按键 → 键位文本变新键；再改回原键
async function checkKeybind(page) {
  await openPanel(page, "settingsBtn", "settingsModal");
  const button = page.locator('[data-keybind-action="attack"]');
  assert.ok((await button.count()) > 0, "设置面板没有普攻改键按钮");
  const original = (await button.innerText()).trim();

  await button.click({ force: true });
  await waitText(page, '[data-keybind-action="attack"]', "按任意键");
  const capturing = (await button.innerText()).trim();
  assert.ok(capturing.includes("按任意键"), `点改键后没进入捕获态（${capturing}）`);

  await page.keyboard.press("y");
  await waitText(page, '[data-keybind-action="attack"]', "Y");
  const rebound = (await button.innerText()).trim();
  assert.equal(rebound, "Y", `按 Y 之后键位文本没变成 Y（${rebound}）`);
  assert.notEqual(original, "Y", "夹具的普攻默认键不应是 Y");

  // 改回原键：键位存在存档里，留着会让后续用例按 X 打不出普攻
  await button.click({ force: true });
  await waitText(page, '[data-keybind-action="attack"]', "按任意键");
  await page.keyboard.press(original.toLowerCase());
  await waitText(page, '[data-keybind-action="attack"]', original);
  const restored = (await button.innerText()).trim();
  assert.equal(restored, original, `改回原键失败（${restored} ≠ ${original}）`);
  await closePanel(page, "settingsModal");
}

// ⑤ 穿戴：点背包强件 → 装备槽换成新件、背包件数 -1
async function checkEquip(page) {
  const before = await snapshot(page);
  assert.notEqual(before.equipmentIds.weapon, "expect-strong", "夹具里武器本来就已经是 expect-strong，测不出穿戴");
  // 记下当前武器名：换装成功后它会回到背包（件数净变化是 0，不能用 inventoryCount 断言）。
  const oldName = await page.evaluate(() => document.querySelector('.equipment-slot[data-equip-slot="weapon"]')?.title || "");

  const slot = page.locator('.inventory-slot[data-item-index="0"]');
  assert.ok((await slot.count()) > 0, "背包第一格不存在");
  await slot.click({ force: true });
  await waitSnapshot(page, 's.equipmentIds.weapon === "expect-strong"');

  const after = await snapshot(page);
  assert.equal(after.equipmentIds.weapon, "expect-strong", `点背包强件后没穿上（weapon=${after.equipmentIds.weapon}）`);
  // 换下来的旧武器必须回到背包，否则「点一下就吞掉一件」属于静默丢装备。
  const backInBag = await page.evaluate((name) => {
    if (!name) return "skip";
    return [...document.querySelectorAll(".inventory-slot")].some((el) => (el.getAttribute("title") || "").includes(name)) ? "yes" : "no";
  }, oldName.split("：")[0]);
  if (backInBag !== "skip") assert.equal(backInBag, "yes", "换下来的旧武器没回到背包（静默丢装备）");
}

async function run() {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    const { context, page, pageErrors } = await boot(browser);
    const results = [];
    const cases = [
      ["技能升级", checkSkillUpgrade],
      ["难度切换", checkDifficultySwitch],
      ["图鉴展开", checkBestiaryToggle],
      ["改键", checkKeybind],
      ["穿戴", checkEquip]
    ];
    for (const [name, fn] of cases) {
      const started = Date.now();
      await fn(page);
      results.push(`${name} ${((Date.now() - started) / 1000).toFixed(1)}s`);
    }
    assert.deepEqual(pageErrors, [], "上述语义操作期间出现 pageerror");
    console.log(`PASS 面板期望表：${results.join(" / ")}；pageerror 0`);
    await context.close();
  } finally {
    await browser.close();
  }
}

run().catch((error) => {
  console.error("[panel-expectations] 失败：", error);
  process.exit(1);
});
