const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./tests/browser-options.cjs");
const { enterGame, waitForDeferredCss } = require("./tests/game-entry.cjs");
const SAVE_KEY = "oneknife999-prototype-save-v4";
(async () => {
  const b = await chromium.launch(browserLaunchOptions());
  for (const [w, h] of [[320, 480], [390, 844], [844, 390]]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, serviceWorkers: "block", hasTouch: true, isMobile: true });
    const save = JSON.parse(JSON.stringify(require("./saves/mage-100-complete.json")));
    save.currentMapId = "ash_outskirts"; save.abyssFloor = 0; save.difficulty = "normal";
    save.player.x = 300; save.player.y = 1080; save.player.hp = save.player.maxHp;
    await ctx.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)), { key: SAVE_KEY, save });
    const page = await ctx.newPage();
    await enterGame(page, "http://127.0.0.1:4175/?e2e=1"); await waitForDeferredCss(page); await page.waitForTimeout(400);
    await page.evaluate(() => window.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })));
    await page.waitForTimeout(200);
    await page.keyboard.press("KeyF");
    await page.waitForFunction(() => !document.getElementById("shopCard")?.classList.contains("hidden"), null, { timeout: 8000 });
    await page.waitForTimeout(300);
    const r = await page.evaluate(() => {
      const top = document.querySelector(".topbar");
      const card = document.getElementById("shopCard");
      const out = { topbarH: Math.round(top.getBoundingClientRect().height), cardTop: Math.round(card.getBoundingClientRect().top), btns: {} };
      for (const id of ["skillBtn", "difficultyBtn", "bestiaryBtn", "settingsBtn", "muteBtn"]) {
        const el = document.getElementById(id);
        const box = el.getBoundingClientRect();
        const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
        out.btns[id] = Boolean(hit && el.contains(hit));
      }
      return out;
    });
    console.log(`${w}x${h}`, JSON.stringify(r));
    await ctx.close();
  }
  await b.close();
})();
