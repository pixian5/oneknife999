import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { browserLaunchOptions } from "./tests/browser-options.cjs";
import { enterGame } from "./tests/game-entry.cjs";
const SAVE_KEY = "oneknife999-prototype-save-v4";
const save = JSON.parse(readFileSync("./saves/mage-100-complete.json", "utf8"));
save.currentMapId = "ash_outskirts"; save.abyssFloor = 0; save.difficulty = "normal";
save.player.x = 300; save.player.y = 1080; save.player.hp = save.player.maxHp;
const b = await chromium.launch(browserLaunchOptions());
const context = await b.newContext({ viewport: { width: 320, height: 480 }, serviceWorkers: "block", hasTouch: true, isMobile: true });
await context.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)), { key: SAVE_KEY, save });
const page = await context.newPage();
page.on("console", (m) => { if (m.type() === "error") console.log("PAGEERR", m.text()); });
await enterGame(page, "http://127.0.0.1:4175/?e2e=1");
await page.evaluate(() => window.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })));
await page.waitForFunction(() => window.__modalFocusInstalled === true, null, { timeout: 5000 });
await page.waitForTimeout(600);
await page.keyboard.press("KeyF");
await page.waitForTimeout(700);
const hasReveal = await page.evaluate(async () => {
  const src = await (await fetch("src/modal-focus.js?x=1")).text();
  return src.includes("REVEAL_GAP") && src.includes("focusAndReveal");
});
console.log("SRC_HAS_REVEAL", hasReveal);
for (let i = 0; i < 6; i += 1) await page.keyboard.press("Tab");
const info = await page.evaluate(() => {
  const el = document.activeElement;
  const card = document.getElementById("shopCard");
  const chain = [];
  let n = el.parentElement;
  while (n && n !== document.body) { const cs = getComputedStyle(n); chain.push(`${n.id || n.className || n.tagName}:${cs.overflowY}:${n.scrollHeight > n.clientHeight + 1 ? "scrollable" : "no"}`); n = n.parentElement; }
  return { text: el.textContent.trim().slice(0, 10), scrollTop: card.scrollTop, chain: chain.slice(0, 4) };
});
console.log("AFTER6", JSON.stringify(info));
console.log("REVEAL_CALLS", await page.evaluate(() => window.__revealCalls || 0));
const manual = await page.evaluate(() => {
  const el = document.activeElement; const card = document.getElementById("shopCard");
  const before = card.scrollTop;
  const outer = card.getBoundingClientRect(); const inner = el.getBoundingClientRect();
  if (inner.bottom > outer.bottom) card.scrollTop += inner.bottom - outer.bottom + 8;
  return { before, after: card.scrollTop, outerBottom: Math.round(outer.bottom), innerBottom: Math.round(inner.bottom) };
});
console.log("MANUAL", JSON.stringify(manual));
const afterManual = await page.evaluate(() => {
  const el = document.activeElement; const card = document.getElementById("shopCard"); const outer = card.getBoundingClientRect(); const inner = el.getBoundingClientRect();
  return { scrollTop: card.scrollTop, innerBottom: Math.round(inner.bottom), outerBottom: Math.round(outer.bottom) };
});
console.log("AFTER_MANUAL", JSON.stringify(afterManual));
await context.close(); await b.close();
