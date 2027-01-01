// 0.11.126：单条 UI 脚本也做一次「服务端版本」预检。
// 背景：0.11.125 只让 ui-suite 在复用 4174 前核对版本；直接跑 `node tests/ui-smoke.cjs` 这类单条脚本时，
// 站点是谁完全没人管——旧进程/别的 checkout 同样能开局，结果可能假通过。
// 这里用一次性 promise 做预检（同一进程多条用例只打一次），只警告不阻断，避免误伤跨版本调试。
// 连接被拒（服务没起）不算「读不到版本」这种需要提示的异常，交给 enterGame 的快失败统一说明。
function isConnectionRefused(reason) {
  return /ECONNREFUSED|fetch failed|connect ECONNREFUSED|connection refused/i.test(String(reason || ""));
}

let serverCheckPromise = null;
function preflightServer(baseUrl) {
  if (!serverCheckPromise) {
    serverCheckPromise = (async () => {
      try {
        const { checkServerVersion } = await import("../tools/server-version-check.mjs");
        const { readFileSync } = await import("node:fs");
        const { join } = await import("node:path");
        // 0.11.127：按本文件位置找仓库根，不用 process.cwd()。
        // 从子目录（如 tests/）或任意工作目录跑用例时，cwd 不是仓库根 → 读不到 VERSION → 预检静默失效。
        const root = join(__dirname, "..");
        let localVersion = "";
        try {
          localVersion = readFileSync(join(root, "VERSION"), "utf8").trim();
        } catch {
          localVersion = "";
        }
        const verdict = await checkServerVersion({ baseUrl, localVersion });
        if (verdict.status === "mismatch") {
          console.warn(`[game-entry] 警告：${verdict.message}`);
        } else if (verdict.status === "unknown" && verdict.reason && !isConnectionRefused(verdict.reason)) {
          // 0.11.130：服务根本没起时不要再喊「读不到版本」——紧接着 goto 会抛 ERR_CONNECTION_REFUSED，
          // 已有快失败提示（npm run serve / ui-suite --only=）；多打一行只会把真正原因埋掉。
          console.warn(`[game-entry] 提示：无法读取服务端版本（${verdict.reason}），跳过版本核对`);
        }
        return verdict;
      } catch (error) {
        console.warn(`[game-entry] 提示：版本预检本身失败（${error?.message || error}），继续执行用例`);
        return null;
      }
    })();
  }
  return serverCheckPromise;
}

// 0.8.76：macOS Chrome 偶发首屏不落 DOM / 职业卡不可交互。
// 统一入口只重试「加载页面 + 选职业」，不吞任何业务断言。
async function enterGame(page, baseUrl, { tailWait = 200, eagerUi = false } = {}) {
  await preflightServer(baseUrl);
  let lastError = null;
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(String(error && error.message ? error.message : error)));
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      await page.goto(baseUrl, { waitUntil: "load", timeout: 20000 });
      // 0.10.26：不能只等职业卡出现——卡片在 setupClasses() 就进了 DOM，
      // 此时 loadGame() 可能还没跑完。必须等 E2E 桥就绪，并且「已有存档状态」或「职业弹窗已打开」。
      await page.waitForFunction(
        () => {
          const api = window.__ONEKNIFE_E2E__;
          if (!api) return false;
          if (api.snapshot()?.player) return true;
          const modal = document.querySelector("#classModal");
          return Boolean(modal && !modal.classList.contains("hidden"));
        },
        { timeout: 30000 }
      );
      // 职业选择只是准备步骤；直接点 DOM，避开 Playwright 对 transform 卡片的 actionability 等待。
      const needClass = await page.evaluate(() => {
        const card = document.querySelector('[data-class="warrior"]');
        return Boolean(card && !document.querySelector("#classModal")?.classList.contains("hidden"));
      });
      if (needClass) await page.evaluate(() => document.querySelector('[data-class="warrior"]')?.click());
      await page.waitForFunction(() => Boolean(window.__ONEKNIFE_E2E__?.snapshot()?.player), { timeout: 30000 });
      if (eagerUi) {
        // 0.11.523：焦点门禁量的是稳定终态，不测 800ms 职业揭示动画与首帧后 700ms 的延迟补水时序。
        // 只对显式传 eagerUi 的门禁放开：先撤掉首屏门闩让侧栏按终态布局，再提前等非关键 CSS 生效、
        // 按与 hydrateImages 相同的方式消费掉装饰图占位属性（只改 img，不碰任何可聚焦控件）。
        // 普通 UI 用例仍走下方原有等待，保持真实启动时序不被绕过。
        // 读档分支在 setState 与 releaseClassPending 之间有异步刷新（如深渊祝福），快照可读时启动流程
        // 可能还没跑完；若此时抢先撤 class-revealing，稍后 chooseClass/loadGame 会再次加回来又等满 800ms。
        // 等 __oneknifeGameBooted 置真（启动流程收尾）后再一次性撤掉首屏门闩。
        await page.waitForFunction(() => window.__oneknifeGameBooted === true, { timeout: 30000 });
        await page.evaluate(() => {
          document.body.classList.remove("class-pending", "class-revealing");
        });
        await ensureDeferredCss(page);
        await page.evaluate(() => {
          for (const attr of ["data-status-src", "data-ui-src"]) {
            for (const img of document.querySelectorAll(`img[${attr}]`)) {
              if (img.hasAttribute("src")) continue;
              img.src = img.getAttribute(attr);
              img.removeAttribute(attr);
            }
          }
        });
      }
      // 0.10.35：手机首屏把侧栏/动作条拆到首帧之后再显示，进入游戏不再等于 DOM 已全部展开。
      // 统一等到「首帧门闩解除 + 画布已有真实尺寸」，避免各测试用固定 50/150ms 猜启动时间。
      await page.waitForFunction(
        () => {
          const body = document.body;
          const canvas = document.querySelector("#gameCanvas");
          return (
            !body.classList.contains("class-pending") &&
            !body.classList.contains("class-revealing") &&
            canvas &&
            canvas.width > 100 &&
            canvas.height > 100
          );
        },
        { timeout: 30000 }
      );
      // 首帧标记在绘制开始前发出；再等画布真正出现非黑像素，避免测试抢在 renderAll 中途取样。
      // 0.11.526：顺序档焦点门禁只看 DOM 焦点顺序，不截画布也不判像素；跳过整屏 getImageData（高 DPR 下每 100ms 读一遍很吃 CPU），
      // 普通 UI 用例与截图型 qa:focus（eagerUi=false）保持原等待。画布尺寸/首屏门闩/CSS 布局仍由上下的条件等待严格把关。
      if (!eagerUi) {
        await page.waitForFunction(
          () => {
            const canvas = document.querySelector("#gameCanvas");
            if (!canvas || canvas.width < 10 || canvas.height < 10) return false;
            const pixels = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
            for (let index = 0; index < pixels.length; index += 256) {
              if (pixels[index] || pixels[index + 1] || pixels[index + 2]) return true;
            }
            return false;
          },
          { timeout: 30000, polling: 100 }
        );
      }
      // 0.10.40：deferred CSS 生效会改变画布布局并触发一次清空+补帧；
      // 等样式表真正可用后再交给用例取样，避免把中间空白态当成渲染失败。
      await page.waitForFunction(
        () => {
          const link = document.querySelector('link[data-deferred-css="1"]');
          if (link && !link.sheet) return false;
          const canvas = document.querySelector("#gameCanvas");
          const actionBar = document.querySelector(".action-bar");
          if (!canvas || !actionBar) return false;
          // link.sheet 在下载完成前就可能非空；以布局真正生效为准：
          // 画布已有高度且动作条落在视口内，才说明 deferred CSS 已参与计算。
          // 桌面动作条 fixed、手机是底部栅格，不能只认 position:fixed。
          const canvasRect = canvas.getBoundingClientRect();
          const actionRect = actionBar.getBoundingClientRect();
          return canvasRect.height > 100 && actionRect.bottom <= window.innerHeight + 1;
        },
        { timeout: 30000, polling: 50 }
      );
      // 0.11.202：目标卡停靠是懒包（首屏预算），进战斗后才异步到位；取样前等它就绪。
      await page.waitForFunction(() => document.documentElement.dataset.objectiveDock === "1", { timeout: 5000 }).catch(() => {});
      // 0.11.522：门禁场景进门后还要等 HUD 懒包就绪，允许调用方跳过这 200ms 固定缓冲。
      if (tailWait > 0) await page.waitForTimeout(tailWait);
      return;
    } catch (error) {
      // 0.11.122：本地服务没起时，goto 只会得到 ERR_CONNECTION_REFUSED，重试 3 次毫无意义，
      // 只会把「忘了 npm run serve」伪装成 30s 超时。这里直接快失败并给出可执行指令。
      if (String(error?.message || error).includes("ERR_CONNECTION_REFUSED")) {
        throw new Error(
          `无法连接 ${baseUrl}：本地静态服务没有启动。两种跑法：① 先另开一个终端运行 \`npm run serve\`（即 \`python3 tools/serve_static.py 4174 game\`，默认 http://127.0.0.1:4174）再跑本用例；② 直接用 \`node tools/ui-suite.mjs --only=<关键字>\`，它会自己拉起并在结束时关闭。`
        );
      }
      lastError = error;
      // 0.10.39：CI 冷环境下若 E2E 桥/职业弹窗未就绪，留下页面状态与资源时间线，避免只看到 30s 超时。
      const diagnostic = await page
        .evaluate(() => ({
          url: location.href,
          bodyClass: document.body?.className || "",
          cards: document.querySelectorAll("#classOptions .class-option").length,
          modal: document.querySelector("#classModal")?.className || null,
          splash: document.querySelector("#bootSplash")?.className || null,
          e2e: Boolean(window.__ONEKNIFE_E2E__),
          booted: Boolean(window.__oneknifeGameBooted),
          resources: performance
            .getEntriesByType("resource")
            .filter((entry) => /main\.js|vendor\.js|start-map|render\.js/.test(entry.name))
            .map((entry) => ({ name: entry.name.split("/").pop(), duration: Math.round(entry.duration), size: entry.transferSize }))
        }))
        .catch((evalError) => ({ evalError: String(evalError) }));
      console.error("[enterGame] failure", JSON.stringify({ attempt, diagnostic, pageErrors: pageErrors.slice(-5) }));
      if (attempt < 2) await page.reload({ waitUntil: "load", timeout: 20000 }).catch(() => {});
    }
  }
  throw lastError;
}

// 0.10.59：需要单独确认 deferred CSS 的用例统一走这里，避免再用 220/500/1100ms 猜样式是否生效。
// 判定分三层：样式表规则可读、哨兵元素已参与计算、画布/动作条/目标提示连续两帧几何一致。
async function waitForDeferredCss(page, { timeout = 30000 } = {}) {
  await page.waitForFunction(
    () => {
      const link = document.querySelector('link[data-deferred-css="1"]');
      if (!link || !link.sheet) return false;
      let rules = null;
      try {
        rules = link.sheet.cssRules;
      } catch {
        // 跨域样式表读 rules 会抛 SecurityError；本项目同源，抛错时继续等下一轮。
        return false;
      }
      if (!rules || rules.length === 0) return false;
      const tooltip = document.querySelector(".skill-tooltip");
      const hint = document.querySelector("#targetHint");
      const tooltipReady = Boolean(tooltip && getComputedStyle(tooltip).display === "none");
      // targetHint 在 deferred CSS 里才从默认 inline 变成 block；clientHeight>0 可作为第二哨兵。
      const hintReady = Boolean(hint && hint.clientHeight > 0 && getComputedStyle(hint).display !== "inline");
      return tooltipReady || hintReady;
    },
    { timeout, polling: 50 }
  );

  await page.evaluate(
    ({ timeout }) =>
      new Promise((resolve, reject) => {
        const started = performance.now();
        let previous = null;
        let stableFrames = 0;
        const readGeometry = () => {
          const canvas = document.querySelector("#gameCanvas");
          const actionBar = document.querySelector(".action-bar");
          const hint = document.querySelector("#targetHint");
          if (!canvas || !actionBar) return null;
          const canvasRect = canvas.getBoundingClientRect();
          const actionRect = actionBar.getBoundingClientRect();
          const hintRect = hint?.getBoundingClientRect();
          return [
            canvasRect.left,
            canvasRect.top,
            canvasRect.width,
            canvasRect.height,
            actionRect.left,
            actionRect.top,
            actionRect.width,
            actionRect.height,
            hintRect?.left ?? 0,
            hintRect?.top ?? 0,
            hintRect?.width ?? 0,
            hintRect?.height ?? 0
          ].map((value) => Math.round(value * 100) / 100);
        };
        const tick = () => {
          const current = readGeometry();
          if (current && previous && current.every((value, index) => value === previous[index])) {
            stableFrames += 1;
            // 第一帧建立基线，第二帧与第一帧完全一致即视为连续两帧稳定。
            if (stableFrames >= 1) {
              resolve(current);
              return;
            }
          } else {
            stableFrames = 0;
          }
          previous = current;
          if (performance.now() - started > timeout) {
            reject(new Error(`deferred CSS 后布局连续两帧不一致（>${timeout}ms）`));
            return;
          }
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
    { timeout }
  );
}

// 0.11.81：有些用例停在「选职业」阶段（此时 main.js 还没到 first-frame，不会请求 deferred），
// 却要量侧栏/动作条这些只在 deferred 里才有样式的元素。ensureDeferredCss 先按需补一张
// link（已存在就跳过），再走 waitForDeferredCss 的三层哨兵。
// 补的 link 与 main.js 稍后自己插的那张同 URL，浏览器命中缓存；重复的样式表规则幂等。
async function ensureDeferredCss(page, { timeout = 30000 } = {}) {
  await page.evaluate(() => {
    if (document.querySelector('link[data-deferred-css="1"]')) return;
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.dataset.deferredCss = "1";
    // 版本参数只作缓存键；文件名唯一，随便取一个固定值即可。
    link.href = "game-deferred.css?v=e2e";
    document.head.appendChild(link);
  });
  await waitForDeferredCss(page, { timeout });
}

module.exports = { enterGame, waitForDeferredCss, ensureDeferredCss, preflightServer, isConnectionRefused };
