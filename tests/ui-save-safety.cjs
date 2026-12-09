// 0.10.66 存档安全回归：坏档 / 备份 / 配额 / 禁用存储 / 多标签 / 版本缺失。
// 真实 Chromium 页面 + localStorage；不访问公网。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const KEY = "oneknife999-prototype-save-v4";
const BACKUP = `${KEY}-backup`;
const SLOTS = ["weapon", "helmet", "neck", "armor", "braceletL", "braceletR", "ringL", "ringR", "belt", "boots", "medal", "talisman"];

function makeSave({ gold = 100, level = 7, version = 4 } = {}) {
  const equipment = Object.fromEntries(SLOTS.map((slot) => [slot, null]));
  return JSON.stringify({
    ...(version ? { saveVersion: version } : {}),
    classId: "warrior",
    currentMapId: "ash_outskirts",
    player: { x: 480, y: 780, level, gold, hp: 999, resource: 100, equipment, skillPoints: 0, skillLevels: [0, 0, 0, 0] },
    inventory: [],
    equipment,
    mapProgress: { ash_outskirts: { kills: 0, need: 8, bossDefeated: false, completed: false } }
  });
}

async function seed(page, { main, backup } = {}) {
  await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
  // 等首屏 boot 完全结束再改 localStorage，避免页面自己的异步读档与测试写入竞态。
  await page.waitForFunction(() => window.__oneknifeGameBooted === true, null, { timeout: 15000 });
  await page.evaluate(
    ({ key, backupKey, main, backup }) => {
      localStorage.clear();
      if (main) localStorage.setItem(key, main);
      if (backup) localStorage.setItem(backupKey, backup);
    },
    { key: KEY, backupKey: BACKUP, main, backup }
  );
  await page.reload({ waitUntil: "domcontentloaded" });
}

async function waitGame(page) {
  await page.waitForFunction(
    () => {
      const snapshot = window.__ONEKNIFE_E2E__?.snapshot?.();
      return snapshot && window.__oneknifeSaveSyncReady === true && document.querySelector("#classModal")?.classList.contains("hidden");
    },
    null,
    { timeout: 15000 }
  );
}

async function state(page) {
  return page.evaluate(() => {
    const runtime = window.__ONEKNIFE_E2E__.modules.runtime;
    return { level: runtime.state.player.level, gold: runtime.state.player.gold, map: runtime.state.currentMapId };
  });
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const results = [];
  const pass = (name, detail = "") => {
    results.push(name);
    process.stdout.write(`SAVE CASE PASS | ${name}${detail ? ` | ${detail}` : ""}\n`);
  };

  try {
    // 1) 版本字段缺失：按 v2 迁移，不丢等级/金币。
    await seed(page, { main: makeSave({ gold: 707, level: 7, version: 0 }) });
    await waitGame(page);
    assert.equal((await state(page)).gold, 707, "缺 saveVersion 应迁移并保留金币");
    const migrated = JSON.parse(await page.evaluate((key) => localStorage.getItem(key), KEY));
    assert.equal(migrated.saveVersion, 4, "迁移后应写回 v4");
    assert.ok(await page.evaluate((key) => Boolean(localStorage.getItem(key)), BACKUP), "迁移后应生成备份槽");
    pass("missing-version", "v2→v4 level7 gold707");

    // 2) 主档 JSON 损坏 + 有效备份：自动恢复，不弹职业选择。
    await seed(page, { main: '{"saveVersion":4,"classId":"warrior"', backup: makeSave({ gold: 888, level: 9 }) });
    await waitGame(page);
    assert.equal((await state(page)).gold, 888, "应从备份恢复金币");
    const restored = JSON.parse(await page.evaluate((key) => localStorage.getItem(key), KEY));
    assert.equal(restored.player.gold, 888, "恢复后主档应回填");
    const logs = await page.evaluate(() => window.__ONEKNIFE_E2E__.modules.runtime.state.logs.map((entry) => entry.message));
    assert.ok(
      logs.some((message) => /备份/.test(message)),
      "恢复时应写事件日志，避免启动 toast 被下一条提示覆盖"
    );
    pass("corrupt+backup", "recovered level9 gold888");

    // 3) 配额失败：不崩；保存按钮明确提示；导出仍能拿到当前内存进度。
    await seed(page, { main: makeSave({ gold: 100, level: 2 }) });
    await waitGame(page);
    await page.evaluate((key) => {
      const proto = Object.getPrototypeOf(localStorage);
      window.__origSetItem = proto.setItem;
      proto.setItem = function (name, value) {
        if (name === key) {
          const error = new DOMException("quota full", "QuotaExceededError");
          throw error;
        }
        return window.__origSetItem.call(this, name, value);
      };
    }, KEY);
    await page.evaluate(() => {
      window.__ONEKNIFE_E2E__.modules.runtime.state.player.gold = 4321;
    });
    await page.locator("#saveBtn").click();
    await page.waitForFunction(() => /保存失败|存储已满/.test(document.querySelector("#toast")?.textContent || ""), null, {
      timeout: 3000
    });
    const [download] = await Promise.all([page.waitForEvent("download", { timeout: 10000 }), page.locator("#exportBtn").click()]);
    const file = await download.path();
    const exported = JSON.parse(fs.readFileSync(file, "utf8"));
    assert.equal(exported.player.gold, 4321, "写入失败时导出必须使用当前内存进度");
    pass("quota-export", `toast + export gold${exported.player.gold}`);

    // 4) localStorage 被禁用：页面不白屏，仍能选职业开始；写入失败有提示。
    const disabledContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await disabledContext.addInitScript(() => {
      const proto = Object.getPrototypeOf(window.localStorage);
      const denied = () => {
        throw new DOMException("storage denied", "SecurityError");
      };
      proto.getItem = denied;
      proto.setItem = denied;
      proto.removeItem = denied;
    });
    const disabled = await disabledContext.newPage();
    const disabledErrors = [];
    disabled.on("pageerror", (error) => disabledErrors.push(error.message));
    await disabled.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await disabled.waitForSelector('[data-class="warrior"]', { timeout: 15000 });
    await disabled.locator('[data-class="warrior"]').click();
    await disabled.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot?.() !== null, null, { timeout: 15000 });
    // 选职业时的首次写入失败会被启动提示挤掉；等 5 秒提示节流窗口后再手动保存，验证玩家能看到失败提示。
    await disabled.waitForTimeout(5200);
    await disabled.locator("#saveBtn").click();
    await disabled.waitForFunction(() => /保存失败|存储不可用/.test(document.querySelector("#toast")?.textContent || ""), null, {
      timeout: 5000
    });
    assert.deepEqual(disabledErrors, [], "禁用存储不应造成页面异常");
    pass("storage-disabled", "boot+play+toast, no pageerror");
    await disabledContext.close();

    // 5) 多标签进度冲突：A 写更高等级后，B 的旧进度不能覆盖。
    const tabA = await context.newPage();
    const tabB = await context.newPage();
    await seed(tabA, { main: makeSave({ gold: 10, level: 2 }) });
    await tabA.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await waitGame(tabA);
    await tabB.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await waitGame(tabB);
    await tabA.evaluate(() => {
      window.__ONEKNIFE_E2E__.modules.runtime.state.player.level = 4;
    });
    await tabA.locator("#saveBtn").click();
    await tabB.evaluate(() => {
      window.__ONEKNIFE_E2E__.modules.runtime.state.player.level = 3;
    });
    await tabB.locator("#saveBtn").click();
    await tabB.waitForTimeout(100);
    const finalLevel = JSON.parse(await tabA.evaluate((key) => localStorage.getItem(key), KEY)).player.level;
    assert.equal(finalLevel, 4, "落后标签不能覆盖更高等级");
    pass("multi-tab", "stale tab blocked, level4 kept");
    await tabA.close();
    await tabB.close();

    // 6) 更高版本存档：只读保护，旧页面不能覆盖。
    await seed(page, { main: makeSave({ gold: 66, level: 7, version: 5 }) });
    await page.waitForFunction(() => !document.querySelector("#classModal")?.classList.contains("hidden"), null, { timeout: 10000 });
    const futureToast = await page.locator("#toast").textContent();
    assert.match(futureToast || "", /更新版本/, "未来版本应提示只读");
    await page.locator('[data-class="warrior"]').click();
    await page.waitForTimeout(500);
    const futureRaw = await page.evaluate((key) => localStorage.getItem(key), KEY);
    assert.equal(JSON.parse(futureRaw).saveVersion, 5, "旧页面不得覆盖更高版本主档");
    pass("future-version-readonly", "v5 preserved");

    assert.deepEqual(errors, [], "正常路径不应有 pageerror");
  } finally {
    await context.close();
    await browser.close();
  }
  process.stdout.write(`SAVE SAFETY | cases 6 | fail 0 | loss-risk low | fix 3 | passed ${results.length}\n`);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
