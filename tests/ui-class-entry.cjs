// 0.11.34 新档职业选择页：
// 1) 首次进入没有存档时，不能弹「存档读取失败」误导新玩家（该提示只属于坏档）；
// 2) 横屏手机 568×320 / 640×360 与矮屏 320×480 下，标题和三张职业卡必须在首屏可见，
//    不能被居中弹层裁到视口外，也不能被 Toast 盖住；
// 3) 568×320 下能直接点选道士并进入游戏，证明裁切修复不是只改了几何。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const VIEWPORTS = [
  { name: "landscape-568x320", width: 568, height: 320 },
  { name: "landscape-640x360", width: 640, height: 360 },
  { name: "portrait-320x480", width: 320, height: 480 }
];

async function waitClassModal(page) {
  await page.waitForFunction(
    () => {
      const modal = document.querySelector("#classModal");
      if (!modal || modal.classList.contains("hidden")) return false;
      return document.querySelectorAll("#classOptions .class-option").length === 3;
    },
    { timeout: 30000 }
  );
  // 给可能出现的 Toast 一个完整显示窗口，避免抢在动画前取样。
  await page.waitForTimeout(650);
}

async function readEntryLayout(page) {
  return page.evaluate(() => {
    const modal = document.querySelector("#classModal");
    const intro = document.querySelector(".class-intro");
    const cards = [...document.querySelectorAll("#classOptions .class-option")];
    const toast = document.querySelector("#toast");
    const rect = (node) => {
      const box = node.getBoundingClientRect();
      return {
        left: Number(box.left.toFixed(1)),
        top: Number(box.top.toFixed(1)),
        right: Number(box.right.toFixed(1)),
        bottom: Number(box.bottom.toFixed(1)),
        width: Number(box.width.toFixed(1)),
        height: Number(box.height.toFixed(1))
      };
    };
    return {
      viewport: { width: innerWidth, height: innerHeight },
      modal: { ...rect(modal), overflowY: getComputedStyle(modal).overflowY },
      intro: rect(intro),
      cards: cards.map((card) => {
        const box = rect(card);
        const hit = document.elementFromPoint((box.left + box.right) / 2, (box.top + box.bottom) / 2);
        return {
          classId: card.dataset.class,
          ...box,
          centerHitsCard: Boolean(hit && card.contains(hit))
        };
      }),
      toast: {
        text: toast?.textContent?.trim() || "",
        shown: Boolean(toast?.classList.contains("show"))
      }
    };
  });
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    for (const viewport of VIEWPORTS) {
      const context = await browser.newContext({
        viewport: { width: viewport.width, height: viewport.height }
      });
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));

      await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
      await waitClassModal(page);
      const layout = await readEntryLayout(page);
      const tag = viewport.name;

      assert.deepEqual(errors, [], `${tag} 页面报错：${errors.join(" | ")}`);
      assert.equal(layout.toast.shown, false, `${tag} 新档不应弹 Toast：${layout.toast.text}`);
      assert.ok(!layout.toast.text.includes("存档读取失败"), `${tag} 新档误报存档失败：${layout.toast.text}`);
      assert.ok(layout.intro.top >= 0, `${tag} 职业标题被上边缘裁切：top=${layout.intro.top}`);
      assert.equal(layout.cards.length, 3, `${tag} 职业卡数量不是 3`);
      for (const card of layout.cards) {
        assert.ok(card.width >= 100 && card.height >= 60, `${tag} ${card.classId} 职业卡过小：${JSON.stringify(card)}`);
        assert.ok(
          card.left >= 0 && card.right <= layout.viewport.width + 1,
          `${tag} ${card.classId} 横向超出视口：${JSON.stringify(card)}`
        );
        assert.ok(
          card.top >= 0 && card.bottom <= layout.viewport.height + 1,
          `${tag} ${card.classId} 纵向超出视口：${JSON.stringify(card)}`
        );
        assert.ok(card.centerHitsCard, `${tag} ${card.classId} 卡片中心点被遮挡`);
      }

      if (viewport.name === "landscape-568x320") {
        await page.evaluate(() => document.querySelector('[data-class="taoist"]')?.click());
        await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot?.()?.classId === "taoist", {
          timeout: 20000
        });
        const entered = await page.evaluate(() => ({
          classId: window.__ONEKNIFE_E2E__.snapshot().classId,
          modalHidden: document.querySelector("#classModal").classList.contains("hidden")
        }));
        assert.equal(entered.classId, "taoist", `${tag} 点选道士后未进入游戏`);
        assert.equal(entered.modalHidden, true, `${tag} 进入游戏后职业弹层未关闭`);
      }

      console.log(`${tag}: OK`, JSON.stringify({ intro: layout.intro, cards: layout.cards, toast: layout.toast }));
      await context.close();
    }
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
