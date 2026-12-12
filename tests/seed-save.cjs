// 0.11.39：在页面脚本启动前写入测试存档，避免“先 goto → 写 localStorage → reload”时，
// 首屏自动存档先落盘覆盖测试档。一次安装，后续 reload 不会重复注入；需要换档时用 reseedAndReload。

const SEED_FLAG = "__oneknife_e2e_seed_v1";
const SEED_PENDING = "__oneknife_e2e_seed_pending_v1";

// 安装注入器。initial 只在首次导航写一次；之后普通 reload 跳过。
async function installSaveSeeder(page, key, save) {
  await page.addInitScript(
    ({ key, initial, flag, pendingKey }) => {
      try {
        const pending = sessionStorage.getItem(pendingKey);
        if (pending !== null) {
          localStorage.setItem(key, pending);
          sessionStorage.removeItem(pendingKey);
          return;
        }
        if (sessionStorage.getItem(flag) === "1") return;
        localStorage.setItem(key, initial);
        sessionStorage.setItem(flag, "1");
      } catch {
        // about:blank 等早期文档没有存储权限；目标页会再次执行。
      }
    },
    { key, initial: JSON.stringify(save), flag: SEED_FLAG, pendingKey: SEED_PENDING }
  );
}

// 首次导航：先装注入器，再 goto，让存档早于应用启动。
async function gotoWithSave(page, url, key, save, options = { waitUntil: "domcontentloaded" }) {
  await installSaveSeeder(page, key, save);
  await page.goto(url, options);
}

// 同一页面换档刷新：把新档放进 sessionStorage，下一次 reload 由注入器消费一次。
async function reseedAndReload(page, key, save, options = { waitUntil: "domcontentloaded" }) {
  await page.evaluate(({ pendingKey, raw }) => sessionStorage.setItem(pendingKey, raw), {
    pendingKey: SEED_PENDING,
    raw: JSON.stringify(save)
  });
  await page.reload(options);
}

module.exports = { gotoWithSave, reseedAndReload, SEED_FLAG, SEED_PENDING };
