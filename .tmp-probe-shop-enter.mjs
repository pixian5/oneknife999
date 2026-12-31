import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { browserLaunchOptions } from "./tests/browser-options.cjs";
import { enterGame } from "./tests/game-entry.cjs";

const SAVE_KEY = "oneknife999-prototype-save-v4";
const save = JSON.parse(readFileSync("./saves/mage-100-complete.json", "utf8"));
save.currentMapId = "ash_outskirts"; save.abyssFloor = 0; save.difficulty = "normal";
save.player.x = 300; save.player.y = 1080; save.player.hp = save.player.maxHp;
const b = await chromium.launch(browserLaunchOptions());
const context = await b.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: "block" });
await context.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)), { key: SAVE_KEY, save });
const page = await context.newPage();
await enterGame(page, "http://127.0.0.1:4175/?e2e=1");
await page.evaluate(() => window.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })));
await page.waitForFunction(() => window.__modalFocusInstalled === true, null, { timeout: 5000 });
await page.waitForTimeout(1500);
await page.keyboard.press("KeyF");
await page.waitForTimeout(1200);
console.log("FOCUSABLES", await page.evaluate(() => { const sel = 'button:not([disabled]), a[href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'; const shop = document.getElementById("shopCard"); const arr = [...shop.querySelectorAll(sel)]; return { total: arr.length, visible: arr.filter((e) => { const r = e.getBoundingClientRect(); return r.width > 4 && r.height > 4; }).length, first: arr.slice(0,3).map((e) => e.textContent.trim().slice(0,8) + ":" + Math.round(e.getBoundingClientRect().height)) }; }));
console.log("SHOP_OPEN", await page.evaluate(() => !document.getElementById("shopCard")?.classList.contains("hidden")),
            "PAUSED", await page.evaluate(() => document.body.classList.contains("paused")));

const stops = [];
const acts = [];
for (let i = 0; i < 9; i += 1) {
  await page.keyboard.press("Tab");
  const info = await page.evaluate(() => {
    const el = document.activeElement;
    if (!el) return null;
    const btn = el.closest("button");
    return { inShop: Boolean(el.closest("#shopCard")), text: (el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 10), disabled: btn ? btn.disabled : null, coins: document.querySelector("#shopCoin")?.textContent?.trim() ?? "", potionText: document.querySelector("#shopPotionCount")?.textContent?.trim() ?? "", all: document.getElementById("shopCard")?.innerText.replace(/\s+/g, " ").slice(0, 120) };
  });
  if (!info) break;
  stops.push(`${info.inShop ? "店" : "外"}:${info.text}${info.disabled ? "(禁)" : ""}`);
  if (info.inShop && info.disabled === false) {
    await page.keyboard.press("Enter");
    await page.waitForTimeout(180);
    const after = await page.evaluate(() => (document.getElementById("shopCard")?.innerText || "").replace(/\s+/g, " ").slice(0, 120));
    acts.push(`${info.text}: ${info.all} => ${after}`);
  }
}
console.log("STOPS", stops.join(" | "));
console.log("ENTER_EFFECTS", acts.length, acts.map((x) => x.slice(0, 160)).join(" ;; "));
await context.close();
await b.close();
