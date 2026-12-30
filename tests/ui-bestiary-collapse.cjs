// 0.11.181：图鉴按章节折叠回归。
// 现场：10 章 106 种在 320×568 上渲染成 2,387px（十几屏），玩家找不到某一章。
// 现在章节标题是开关，默认全部折叠 → 一屏扫完 10 行章节目录（含「已收集/总数」与对勾）。
// 守四件事：
//   A. 默认全折叠：10 个章节标题、0 个网格、总高比旧版长条大幅下降；
//   B. 标题是触屏规格按钮（≥40 高、整行可点、中心点命中自己、aria-expanded 与箭头一致）；
//   C. 点开/收起单章：只展开该章、条目真的出现（含未收集占位）、高度随之变化、其它章不受影响；
//   D. 折叠状态跨开关保留（同一次会话内），章节顺序不因折叠打乱；
//   E. 0.11.185：说明行的一键「全部展开 / 全部收起」与文案联动。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame, waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
// 旧版（全部展开渲染）在 320×568 实测 2,387px；折叠后应在 700 以内，留出余量但不允许回到长条。
// 0.11.467：章节标题从 40 抬到 44（触摸下限），10 行合计 +40px，上限从 700 提到 720。
// 这条断言是「折叠真的生效」的护栏（旧版全部展开 2,387），不是像素长相，按行高重算即可。
const MAX_COLLAPSED_SCROLL = 720;

const readBestiary = (page) =>
  page.evaluate(() => {
    const box = document.querySelector("#bestiaryModal .skill-modal-box");
    const heads = [...document.querySelectorAll("#bestiaryList .bestiary-chapter-head")];
    return {
      scrollH: box.scrollHeight,
      clientH: box.clientHeight,
      chapters: heads.length,
      expanded: heads.filter((head) => head.getAttribute("aria-expanded") === "true").length,
      grids: document.querySelectorAll("#bestiaryList .bestiary-grid").length,
      entries: document.querySelectorAll("#bestiaryList .bestiary-entry").length,
      unknown: document.querySelectorAll("#bestiaryList .bestiary-entry.unknown").length,
      heads: heads.map((head) => ({
        text: head.textContent.replace(/\s+/g, " ").trim(),
        expanded: head.getAttribute("aria-expanded"),
        chevron: head.querySelector(".chapter-chevron")?.textContent.trim(),
        height: Math.round(head.getBoundingClientRect().height),
        chapter: head.dataset.toggleChapter
      }))
    };
  });

const openBestiary = async (page) => {
  await page.locator("#bestiaryBtn").click();
  await page.waitForFunction(() => !document.getElementById("bestiaryModal").classList.contains("hidden"), null, {
    timeout: 10000
  });
  await page.waitForFunction(() => document.querySelectorAll("#bestiaryList .bestiary-chapter-head").length === 10, null, {
    timeout: 20000
  });
};

const closeBestiary = async (page) => {
  await page.locator("#bestiaryModal .modal-close").click();
  await page.waitForFunction(() => document.getElementById("bestiaryModal").classList.contains("hidden"), null, {
    timeout: 8000
  });
};

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const context = await browser.newContext({ viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await enterGame(page, BASE_URL);
  await waitForDeferredCss(page);
  await page.evaluate(() => window.__ONEKNIFE_E2E__.maps.load());
  await page.waitForFunction(() => window.__ONEKNIFE_E2E__.maps.ready, null, { timeout: 30000 });

  // A. 默认全部折叠。
  await openBestiary(page);
  const collapsed = await readBestiary(page);
  assert.equal(collapsed.chapters, 10, `章节数应为 10，实际 ${collapsed.chapters}`);
  assert.equal(collapsed.expanded, 0, `默认应全部折叠，实际展开 ${collapsed.expanded} 章`);
  assert.equal(collapsed.grids, 0, "默认折叠时不应渲染任何怪物网格");
  assert.equal(collapsed.entries, 0, "默认折叠时不应渲染任何怪物条目");
  assert.ok(
    collapsed.scrollH <= MAX_COLLAPSED_SCROLL,
    `折叠后总高仍偏大：${collapsed.scrollH} > ${MAX_COLLAPSED_SCROLL}（旧版全部展开是 2,387）`
  );
  assert.match(collapsed.heads[0].text, /^第1章/, `首章标题不对：${collapsed.heads[0].text}`);
  assert.match(collapsed.heads[0].text, /\d+\/\d+/, `章节标题应带「已收集/总数」：${collapsed.heads[0].text}`);

  // B. 标题是触屏规格按钮：高度、命中、箭头与 aria 一致。
  assert.ok(collapsed.heads[0].height >= 40, `章节标题最小高应 ≥40，实际 ${collapsed.heads[0].height}`);
  const hit = await page.evaluate(() => {
    const head = document.querySelector("#bestiaryList .bestiary-chapter-head");
    const rect = head.getBoundingClientRect();
    const hitEl = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    return hitEl === head || head.contains(hitEl);
  });
  assert.equal(hit, true, "章节标题中心点没有命中自己（被别的元素盖住）");
  for (const head of collapsed.heads) {
    assert.equal(head.chevron, "▸", `折叠章应显示 ▸：${head.text}`);
  }

  // C. 点开第 3 章：只有它展开，条目出现，高度变大；其它章仍折叠。
  const target = collapsed.heads[2].chapter;
  await page.locator(`#bestiaryList .bestiary-chapter-head[data-toggle-chapter="${target}"]`).click();
  await page.waitForFunction(
    (chapter) =>
      document.querySelector(`#bestiaryList .bestiary-chapter-head[data-toggle-chapter="${chapter}"]`)?.getAttribute("aria-expanded") ===
      "true",
    target,
    { timeout: 8000 }
  );
  const opened = await readBestiary(page);
  assert.equal(opened.expanded, 1, `只应有 1 章展开，实际 ${opened.expanded}`);
  assert.equal(opened.grids, 1, `只应有 1 个网格，实际 ${opened.grids}`);
  assert.ok(opened.entries > 0, "展开后没有渲染任何怪物条目");
  assert.ok(opened.scrollH > collapsed.scrollH + 20, `展开后总高没有变大：${collapsed.scrollH} → ${opened.scrollH}`);
  assert.equal(opened.heads[2].chevron, "▾", `展开章应显示 ▾：${opened.heads[2].text}`);
  assert.ok(opened.unknown > 0, "全新存档下展开章节应出现「???（未收集）」占位");
  assert.match(opened.heads[2].text, /第3章/, `章节顺序被打乱：第 3 行是 ${opened.heads[2].text}`);

  // D. 折叠状态跨开关保留（同一次会话内）。
  await closeBestiary(page);
  await openBestiary(page);
  const reopened = await readBestiary(page);
  assert.equal(reopened.expanded, 1, "重新打开后展开状态丢失");
  assert.equal(reopened.heads[2].expanded, "true", `重新打开后第 3 章应仍展开：${reopened.heads[2].expanded}`);

  // 再点一次收起：网格消失，高度回落到折叠值附近。
  await page.locator(`#bestiaryList .bestiary-chapter-head[data-toggle-chapter="${target}"]`).click();
  await page.waitForFunction(() => document.querySelectorAll("#bestiaryList .bestiary-grid").length === 0, null, {
    timeout: 8000
  });
  const closed = await readBestiary(page);
  assert.equal(closed.expanded, 0, "收起后仍有章节展开");
  assert.ok(closed.scrollH <= MAX_COLLAPSED_SCROLL, `收起后高度未回落：${closed.scrollH}`);

  // E. 0.11.185：一键「全部展开 / 全部收起」。
  // 默认全折叠只解决「找得到某一章」；想横向比较各章缺多少时点 10 下太蠢，所以给一个总开关。
  const toggleAll = page.locator("[data-toggle-all-chapters]");
  assert.equal((await toggleAll.textContent()).trim(), "全部展开", "折叠态下总开关文案应为「全部展开」");
  await toggleAll.click();
  await page.waitForFunction(() => document.querySelectorAll("#bestiaryList .bestiary-grid").length === 10, null, {
    timeout: 8000
  });
  const allOpen = await readBestiary(page);
  assert.equal(allOpen.expanded, 10, `全部展开后应 10 章都展开：${allOpen.expanded}`);
  assert.ok(allOpen.scrollH > 1500, `全部展开后高度应回到长条量级：${allOpen.scrollH}`);
  assert.equal((await toggleAll.textContent()).trim(), "全部收起", "展开态下总开关文案应为「全部收起」");
  await toggleAll.click();
  await page.waitForFunction(() => document.querySelectorAll("#bestiaryList .bestiary-grid").length === 0, null, {
    timeout: 8000
  });
  const allClosed = await readBestiary(page);
  assert.equal(allClosed.expanded, 0, `全部收起后仍有章节展开：${allClosed.expanded}`);
  assert.ok(allClosed.scrollH <= MAX_COLLAPSED_SCROLL, `全部收起后高度未回落：${allClosed.scrollH}`);

  assert.deepEqual(errors, [], `页面报错：${JSON.stringify(errors)}`);
  console.log(
    `PASS 图鉴章节折叠：10 章默认全折叠 ${collapsed.scrollH}/${collapsed.clientH}（旧版 2,387），` +
      `展开第 3 章 ${opened.entries} 条（未收集 ${opened.unknown}）→ ${opened.scrollH}，重开后保留，收起回 ${closed.scrollH}；` +
      `全部展开 ${allOpen.scrollH} → 全部收起 ${allClosed.scrollH}`
  );
  await browser.close();
})();
