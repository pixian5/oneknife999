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
await page.waitForTimeout(800);
await page.keyboard.press("KeyF");
await page.waitForTimeout(800);
await page.evaluate(() => {
  window.__prev = [];
  window.addEventListener("keydown", (e) => {
    if (e.key !== "Tab") return;
    window.__prev.push(e.defaultPrevented);
  }, true);
});
const state = await page.evaluate(() => ({
  shopCls: document.getElementById("shopCard")?.className,
  pauseCls: document.getElementById("pauseOverlay")?.className,
  bodyCls: document.body.className,
  openModals: ["classModal","bestiaryModal","settingsModal","skillModal","difficultyModal","abyssBlessingModal","itemSheet"].filter((id) => { const el = document.getElementById(id); return el && !el.classList.contains("hidden"); })
}));
console.log("STATE", JSON.stringify(state));
const seq = [];
for (let i = 0; i < 6; i += 1) {
  await page.keyboard.press("Tab");
  seq.push(await page.evaluate(() => {
    const el = document.activeElement;
    return `${(el.textContent || "").trim().slice(0, 8)}@${el.closest("#shopCard") ? "shop" : el.closest(".top-actions") ? "top" : el.closest(".action-bar") ? "ACT" : "other"}`;
  }));
}
console.log("SEQ", seq.join(" -> "));
console.log("PREVENTED", JSON.stringify(await page.evaluate(() => window.__prev)));
await context.close();
await b.close();
