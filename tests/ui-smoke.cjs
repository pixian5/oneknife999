const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame, ensureDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "mobile", width: 390, height: 844 },
  { name: "mobile-360", width: 360, height: 640 }
];

async function verifyViewport(browser, viewport) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await enterGame(page, BASE_URL);
  // 0.11.81：HUD/动作条/提示条的样式都在 deferred，此前靠下面的固定 sleep 猜样式到没到。
  await ensureDeferredCss(page);
  await page.waitForTimeout(150);

  const layout = await page.evaluate(() => {
    const canvas = document.querySelector("#gameCanvas");
    const actionBar = document.querySelector(".action-bar").getBoundingClientRect();
    const canvasRect = canvas.getBoundingClientRect();
    const pixels = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
    let coloredPixels = 0;
    for (let index = 0; index < pixels.length; index += 64) {
      if (pixels[index] || pixels[index + 1] || pixels[index + 2]) coloredPixels += 1;
    }
    return {
      documentScrollHeight: document.documentElement.scrollHeight,
      documentClientHeight: document.documentElement.clientHeight,
      bodyScrollHeight: document.body.scrollHeight,
      bodyClientHeight: document.body.clientHeight,
      actionBarBottom: actionBar.bottom,
      canvasWidth: canvasRect.width,
      canvasHeight: canvasRect.height,
      coloredPixels,
      // 0.8.7：顶栏按钮在窄屏必须全部落在视口内且中心点可命中（此前 390px 下保存/重置溢出到视口外）。
      // 0.8.14：≤760px 把导出/导入/保存/重置收进设置面板，顶栏只留 5 个高频按钮，这里只校验可见按钮。
      topButtonsOutside: [...document.querySelectorAll(".top-actions .icon-button")]
        .filter((button) => button.getBoundingClientRect().width > 0)
        .filter((button) => {
          const rect = button.getBoundingClientRect();
          return rect.left < -0.5 || rect.right > window.innerWidth + 0.5;
        })
        .map((button) => button.textContent.trim()),
      topButtonsHit: [...document.querySelectorAll(".top-actions .icon-button")]
        .filter((button) => button.getBoundingClientRect().width > 0)
        .every((button) => {
          const rect = button.getBoundingClientRect();
          const el = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
          return el === button || (el && button.contains(el));
        }),
      // 顶栏按钮文字一律单行：过去 761-900px 区间被压成「技/能」竖排单字。
      // 0.11.398：静音键的图标曾被 refreshMuteLabel 的 textContent 赋值抹掉，
      // 顶栏于是 4 个带图标按钮 + 1 个纯文字按钮（412 档 57/57/57/57/36），文案还可能被写成「音效音效」。
      // 这里钉住：文案只能是「音效 / 静音中」二选一，且同排其它按钮带图标时静音键也必须带图标。
      muteButton: (() => {
        const mute = document.querySelector("#muteBtn");
        if (!mute) return null;
        const siblings = [...document.querySelectorAll(".top-actions .icon-button")].filter(
          (button) => button !== mute && button.getBoundingClientRect().width > 0
        );
        return {
          text: mute.textContent.trim(),
          hasIcon: !!mute.querySelector("img.btn-ico"),
          siblingIcons: siblings.filter((button) => button.querySelector("img.btn-ico")).length,
          width: Math.round(mute.getBoundingClientRect().width)
        };
      })(),
      topButtonsSingleLine: [...document.querySelectorAll(".top-actions .icon-button")]
        .filter((button) => button.getBoundingClientRect().width > 0)
        .every((button) => button.getBoundingClientRect().height <= 40)
    };
  });

  assert.deepEqual(layout.topButtonsOutside, [], `${viewport.name} 顶栏按钮溢出视口：${JSON.stringify(layout.topButtonsOutside)}`);
  assert.ok(layout.topButtonsHit, `${viewport.name} 顶栏按钮中心点不可命中`);
  assert.ok(layout.topButtonsSingleLine, `${viewport.name} 顶栏按钮被压成多行`);
  if (layout.muteButton) {
    assert.ok(["音效", "静音中"].includes(layout.muteButton.text), `${viewport.name} 静音键文案异常「${layout.muteButton.text}」`);
    if (layout.muteButton.siblingIcons > 0) {
      assert.ok(layout.muteButton.hasIcon, `${viewport.name} 静音键丢了图标（同排其它按钮都有）`);
    }
  }

  // 0.8.14：窄屏把存档入口移进设置面板，入口必须真的可点开、四个操作都在。
  const archiveInTopbar = await page.evaluate(
    () => document.querySelector(".top-actions .icon-button.top-archive").getBoundingClientRect().width > 0
  );
  await page.locator("#settingsBtn").click();
  const archiveRowVisible = await page.locator(".settings-save-row").isVisible();
  if (!archiveInTopbar) {
    assert.ok(archiveRowVisible, `${viewport.name} 顶栏隐藏了存档按钮，设置面板也没有存档入口`);
    for (const action of ["export", "import", "save", "reset"]) {
      assert.ok(await page.locator(`[data-save-action="${action}"]`).isVisible(), `${viewport.name} 设置面板缺少存档操作 ${action}`);
    }
  }
  await page.locator("[data-close-settings]").click();

  // 0.8.7：选完职业立即落盘，保证新档不会因为选完就关页面而丢失（0.8.6 已修行为，这里补断言防回归）。
  const savedBytes = await page.evaluate(() => (localStorage.getItem("oneknife999-prototype-save-v4") || "").length);
  assert.ok(savedBytes > 0, `${viewport.name} 选择职业后未立即写入存档`);

  assert.ok(
    layout.documentScrollHeight <= layout.documentClientHeight,
    `${viewport.name} document 出现纵向滚动：${JSON.stringify(layout)}`
  );
  assert.ok(layout.bodyScrollHeight <= layout.bodyClientHeight, `${viewport.name} body 出现纵向滚动：${JSON.stringify(layout)}`);
  assert.ok(layout.actionBarBottom <= viewport.height + 1, `${viewport.name} 底部技能栏超出视口：${JSON.stringify(layout)}`);
  assert.ok(
    layout.canvasWidth > 100 && layout.canvasHeight > 100 && layout.coloredPixels > 100,
    `${viewport.name} Canvas 空白或尺寸异常：${JSON.stringify(layout)}`
  );

  const areaSkill = page.locator('[data-skill="1"]');
  await areaSkill.hover();
  const tooltip = areaSkill.locator(".skill-tooltip");
  await assert.doesNotReject(() => tooltip.waitFor({ state: "visible" }));
  assert.match(await tooltip.textContent(), /范围：以角色为中心/);
  const previewSkill = await page.evaluate(() => window.__ONEKNIFE_E2E__.snapshot()?.player.previewSkill);
  assert.equal(previewSkill, 1, `${viewport.name} 范围技能悬停未启用角色中心范围预览`);

  // 0.3.2 键位：普攻默认 X（紧邻 1-5 技能键），设置面板可改键并同步 HUD，恢复默认后回到 X
  const attackKey = page.locator("#normalAttackBtn .attack-key");
  assert.equal((await attackKey.textContent()).trim(), "X", `${viewport.name} 普攻默认键位不是 X`);
  await page.locator("#settingsBtn").click();
  await page.locator('[data-keybind-action="attack"]').click();
  await page.keyboard.press("z");
  await page.waitForTimeout(100);
  assert.equal((await page.locator('[data-keybind-action="attack"]').textContent()).trim(), "Z", `${viewport.name} 改键未生效`);
  assert.match(await page.locator("#combatHint").textContent(), /Z 普攻/, `${viewport.name} 操作提示未跟随改键`);
  assert.equal((await attackKey.textContent()).trim(), "Z", `${viewport.name} 普攻按钮角标未跟随改键`);
  await page.locator("#keybindReset").click();
  await page.waitForTimeout(100);
  assert.equal((await attackKey.textContent()).trim(), "X", `${viewport.name} 恢复默认未回到 X`);
  await page.locator("[data-close-settings]").click();
  await page.waitForTimeout(100);

  // 虚拟摇杆：按住向右拖到圆盘外，等待约 400ms 后角色应向右移动；松开后摇杆复位
  const pad = page.locator("#joystickPad");
  const padBox = await pad.boundingBox();
  assert.ok(padBox && padBox.width >= 60 && padBox.height >= 60, `${viewport.name} 摇杆尺寸异常：${JSON.stringify(padBox)}`);
  const beforeX = await page.evaluate(() => window.__ONEKNIFE_E2E__.snapshot()?.player.x);
  const centerX = padBox.x + padBox.width / 2;
  const centerY = padBox.y + padBox.height / 2;
  await page.mouse.move(centerX, centerY);
  await page.mouse.down();
  await page.mouse.move(centerX + padBox.width + 30, centerY, { steps: 5 });
  await page.waitForTimeout(400);
  const activeDuringDrag = await page.evaluate(() => document.querySelector("#joystickPad").classList.contains("active"));
  assert.equal(activeDuringDrag, true, `${viewport.name} 摇杆拖拽时未进入激活态`);
  await page.mouse.up();
  const afterX = await page.evaluate(() => window.__ONEKNIFE_E2E__.snapshot()?.player.x);
  assert.ok(afterX - beforeX > 20, `${viewport.name} 摇杆拖拽未使角色向右移动：${beforeX} → ${afterX}`);
  const activeAfterRelease = await page.evaluate(() => document.querySelector("#joystickPad").classList.contains("active"));
  assert.equal(activeAfterRelease, false, `${viewport.name} 松开后摇杆未复位`);

  assert.deepEqual(errors, [], `${viewport.name} 页面异常`);
  process.stdout.write(`UI ${viewport.name} ${viewport.width}x${viewport.height}: PASS\n`);
  await context.close();
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    for (const viewport of VIEWPORTS) await verifyViewport(browser, viewport);
    process.stdout.write("ALL UI SMOKE TESTS PASSED\n");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
