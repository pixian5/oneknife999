// 0.11.204：区域导航卡片不能「骑」在容器右沿上（露出半张卡）。
// 现场（0.11.203 线上）：卡片固定 104px（窄屏 92px），而侧栏容器宽只有 176 / 192 / 306——
// 320×480 容器 176 放不下 2×92+4=188 → 第 2 张露出半张；1440×900 容器 306 放不下 3×104+10=322 → 第 3 张露半张。
// 半张卡比完全不露更像布局坏了，也没有可见滚动条提示；改成按容器均分后可见边界与右沿精确对齐。
// 本用例守（两档容器宽不同，必须都量，单档会漏——390 档 2×92+4=188 ≤ 192 本来就正好放下）：
//   A. 任意 .region-node 不得跨容器右沿（左沿在容器内、右沿在容器外）；
//   B. 至少 1 张完整可见，且完整可见张数是整数（不出现 1.85 张）；
//   C. 容器仍可横向滚动（scrollWidth > clientWidth），后续关卡可达。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame, waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const VIEWPORTS = [
  { name: "phone-xs-320", width: 320, height: 480, touch: true },
  { name: "desktop-1440", width: 1440, height: 900, touch: false }
];

const readCards = (page) =>
  page.evaluate(() => {
    const list = document.querySelector("#regionList");
    if (!list) return null;
    const lr = list.getBoundingClientRect();
    return {
      listLeft: +lr.left.toFixed(1),
      listRight: +lr.right.toFixed(1),
      scrollWidth: list.scrollWidth,
      clientWidth: list.clientWidth,
      nodes: [...list.querySelectorAll(".region-node")].map((node) => {
        const r = node.getBoundingClientRect();
        // 0.11.395：卡片只有 86px，名字原来可用 70px 而「001 · 灰烬村外」需 72px，
        // 被 ellipsis 吃掉 2px（末字糊掉一截）——这里把「名字不得被截」钉死。
        const name = node.querySelector(".region-name");
        return {
          id: node.dataset.mapId,
          current: node.classList.contains("current"),
          l: +r.left.toFixed(1),
          r: +r.right.toFixed(1),
          w: +r.width.toFixed(1),
          name: name ? name.textContent : "",
          nameOverflow: name ? name.scrollWidth - name.clientWidth : 0
        };
      })
    };
  });

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    for (const viewport of VIEWPORTS) {
      const context = await browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        hasTouch: viewport.touch,
        isMobile: viewport.touch
      });
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));

      await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
      await enterGame(page, BASE_URL);
      await waitForDeferredCss(page);
      await page.waitForFunction(() => document.querySelectorAll("#regionList .region-node").length === 6, null, {
        timeout: 20000
      });

      const cards = await readCards(page);
      assert.ok(cards, `${viewport.name}：找不到 #regionList`);

      const straddling = cards.nodes.filter((n) => n.l < cards.listRight - 0.5 && n.r > cards.listRight + 0.5);
      assert.equal(
        straddling.length,
        0,
        `${viewport.name}：区域卡骑在容器右沿上（半张卡）${JSON.stringify(straddling)}，容器 ${cards.listLeft}–${cards.listRight}`
      );

      const fullyVisible = cards.nodes.filter((n) => n.l >= cards.listLeft - 0.5 && n.r <= cards.listRight + 0.5);
      assert.ok(fullyVisible.length >= 1, `${viewport.name}：区域卡至少要有一张完整可见，实际 ${JSON.stringify(cards.nodes)}`);

      // 0.11.395：区域名不得被 ellipsis 截断（86px 卡片里「001 · 灰烬村外」曾差 2px）。
      const truncated = cards.nodes.filter((node) => node.nameOverflow > 1);
      assert.deepEqual(
        truncated.map((node) => `${node.name}+${node.nameOverflow}px`),
        [],
        `${viewport.name}：区域名被省略号截断 ${JSON.stringify(truncated)}`
      );

      assert.ok(
        cards.scrollWidth > cards.clientWidth,
        `${viewport.name}：区域列表应仍可横向滚动（后续关卡可达），实际 scrollWidth=${cards.scrollWidth} clientWidth=${cards.clientWidth}`
      );

      // 0.11.400：点区域卡必须有解释（不相邻 / 尚未通关 / 走到发光出口）。
      // 这条路径此前直接调用未导入的 showToast，线上每次点击都抛
      // `ReferenceError: showToast is not defined`——静默失败，玩家只看到「点了没反应」。
      // 这里用真实鼠标逐张点非当前图，断言 toast 真的出现且文案对得上。
      const nonCurrent = cards.nodes.filter((node) => !node.current).slice(0, 3);
      for (const node of nonCurrent) {
        await page.click(`#regionList .region-node[data-map-id="${node.id}"]`, { timeout: 5000 });
        const toastText = await page
          .waitForFunction(
            () => {
              const toast = document.getElementById("toast");
              return toast && toast.classList.contains("show") ? toast.textContent : null;
            },
            null,
            { timeout: 4000 }
          )
          .then((handle) => handle.jsonValue())
          .catch(() => "");
        assert.match(
          toastText || "",
          /不相邻|尚未通关|发光出口/,
          `${viewport.name}：点区域卡「${node.name}」没有给出解释 toast（实际「${toastText}」）`
        );
        await page.waitForFunction(() => !document.getElementById("toast").classList.contains("show"), null, {
          timeout: 4000
        });
      }

      assert.deepEqual(errors, [], `${viewport.name}：页面异常 ${errors.join(" | ")}`);
      console.log(
        `PASS ${viewport.name}：容器 ${Math.round(cards.clientWidth)}px 内完整显示 ${fullyVisible.length} 张（每张 ${fullyVisible[0].w}px），无半张卡，` +
          `列表可横滑，点 ${nonCurrent.length} 张非当前图均有解释 toast`
      );
      await context.close();
    }
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
