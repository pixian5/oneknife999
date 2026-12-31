import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { browserLaunchOptions } from "./tests/browser-options.cjs";
import { enterGame } from "./tests/game-entry.cjs";

const SAVE_KEY = "oneknife999-prototype-save-v4";
const save = JSON.parse(readFileSync("./saves/mage-100-complete.json", "utf8"));
save.currentMapId = "ash_outskirts"; save.abyssFloor = 0; save.difficulty = "normal";
save.player.x = 300; save.player.y = 1080; save.player.hp = save.player.maxHp;
const b = await chromium.launch(browserLaunchOptions());
for (const [w, h] of [[320, 480], [360, 640]]) {
  const context = await b.newContext({ viewport: { width: w, height: h }, serviceWorkers: "block", hasTouch: w <= 900, isMobile: w <= 900 });
  await context.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)), { key: SAVE_KEY, save });
  const page = await context.newPage();
  await enterGame(page, "http://127.0.0.1:4175/?e2e=1");
  await page.evaluate(() => window.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })));
  await page.waitForFunction(() => window.__modalFocusInstalled === true, null, { timeout: 5000 });
  await page.waitForTimeout(600);
  // 小屏开局把商店按钮点开（F 键在触摸档也可用）
  await page.keyboard.press("KeyF");
  await page.waitForTimeout(700);
  const box = await page.evaluate(() => {
    const s = document.getElementById("shopCard");
    const r = s.getBoundingClientRect();
    return { open: !s.classList.contains("hidden"), x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), scrollH: s.scrollHeight, clientH: s.clientHeight, overflowY: getComputedStyle(s).overflowY };
  });
  const rows = [];
  for (let i = 0; i < 12; i += 1) {
    await page.keyboard.press("Tab");
    const r = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const s = document.getElementById("shopCard").getBoundingClientRect();
      return {
        text: (el.textContent || "").trim().slice(0, 10),
        inShop: Boolean(el.closest("#shopCard")),
        top: Math.round(r.top), bottom: Math.round(r.bottom),
        inViewport: r.top >= 0 && r.bottom <= window.innerHeight,
        insideShopBox: r.top >= s.top - 1 && r.bottom <= s.bottom + 1
      };
    });
    if (!r) break;
    rows.push(`${r.inShop ? "店" : "外"}:${r.text} y=${r.top}-${r.bottom} ${r.inViewport ? "视口内" : "视口外"} ${r.insideShopBox ? "卡内" : "卡外"}`);
  }
  console.log(`--- ${w}x${h} shop`, JSON.stringify(box));
  console.log(rows.join("\n"));
  await context.close();
}
await b.close();
