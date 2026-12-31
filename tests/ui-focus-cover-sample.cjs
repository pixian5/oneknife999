// 0.11.499：遮挡五点采样的自证测试。
// 为什么要这条：遮挡判据从「只量中心点」升级成「中心 + 四角内收 15%」，
// 如果只靠真实场景跑一遍看到 0 遮挡，那只能说明「没多报」，不能说明「该报的会报」。
// 这里用合成 DOM 直接打 COVER_SAMPLE（与量具同一份实现），四个断言：
//   1. 右侧 40% 被覆盖层压住 → 报「右上 / 右下」被盖（中心点仍是绿的）。
//   2. 同样的元素只用中心点判 → 判绿（证明旧口径确实漏这种）。
//   3. 无覆盖 → 判绿（不误报）。
//   4. 父元素自己的绘制区域接走采样点 → 判绿（祖先豁免，0.11.497 的老口径不能退回去）。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { COVER_SAMPLE } = require("../tools/focus-audit.cjs");

const PAGE = `<!doctype html><html><head><meta charset="utf-8"><style>
  body { margin: 0; background: #111; }
  #wrap { position: absolute; left: 200px; top: 200px; padding: 20px; background: #222; }
  #btn { width: 120px; height: 40px; background: #e7b36b; border: 0; }
  #cover { position: absolute; left: 300px; top: 200px; width: 100px; height: 80px; background: #3af; z-index: 5; }
  #clipBox { position: absolute; left: 200px; top: 300px; width: 60px; height: 40px; overflow: hidden; background: #444; }
  #clipBtn { position: absolute; left: 30px; top: 0; width: 100px; height: 40px; background: #e7b36b; border: 0; }
  #clipCover { display: none; }
</style></head><body>
  <div id="wrap"><button id="btn">技能</button></div>
  <div id="cover"></div>
  <div id="clipBox"><button id="clipBtn">区域</button></div>
</body></html>`;

async function main() {
  const browser = await chromium.launch(browserLaunchOptions());
  const page = await browser.newPage({ viewport: { width: 480, height: 400 } });
  await page.setContent(PAGE);
  await page.evaluate(`window.__focusCoverSample = ${COVER_SAMPLE.toString()};`);

  const read = () =>
    page.evaluate(() => {
      const el = document.getElementById("btn");
      const rect = el.getBoundingClientRect();
      const center = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
      return {
        five: window.__focusCoverSample(el),
        // 旧口径对照：中心点命中自己/后代就算绿
        centerGreen: !center || center === el || el.contains(center) || center.contains(el),
        width: Math.round(rect.width),
        height: Math.round(rect.height)
      };
    });

  // 1 + 2：右侧被压
  const covered = await read();
  assert.equal(covered.centerGreen, true, "中心点应当命中按钮自己（这就是旧口径的盲区）");
  assert.match(covered.five, /右上@/, `五点采样应报右上被盖，实得「${covered.five}」`);
  assert.match(covered.five, /右下@/, `五点采样应报右下被盖，实得「${covered.five}」`);
  assert.doesNotMatch(covered.five, /左上@|左下@/, `左侧没被压，不该报，实得「${covered.five}」`);

  // 3：移走覆盖层 → 不该报
  await page.evaluate(() => document.getElementById("cover").remove());
  const clean = await read();
  assert.equal(clean.five, "", `无覆盖时应判绿，实得「${clean.five}」`);

  // 4：父元素绘制区域接走采样点 → 不报（祖先豁免）
  await page.evaluate(() => {
    const btn = document.getElementById("btn");
    btn.style.position = "absolute";
    btn.style.left = "8px";
    btn.style.top = "8px";
    // 按钮挪到 wrap 的 padding 区域边缘，四角采样点会落在 wrap 自身的绘制区里
    document.getElementById("wrap").style.padding = "6px";
  });
  const ancestor = await read();
  assert.equal(ancestor.five, "", `命中祖先时不该算遮挡，实得「${ancestor.five}」`);

  // 5：被 overflow 裁掉的右侧不算遮挡（390×844 实测：Tab 把区域节点滚到列表可视框外，右侧两角命中旁边的卡）
  const clip = await page.evaluate(() => {
    const el = document.getElementById("clipBtn");
    return { five: window.__focusCoverSample(el) };
  });
  assert.equal(clip.five, "", `被裁剪祖先裁掉的部分不该算遮挡，实得「${clip.five}」`);
  // 但裁剪框内被别的层压住仍要报（不能因为「有裁剪祖先」就整套豁免）
  await page.evaluate(() => {
    const cover = document.createElement("div");
    cover.id = "clipCoverLive"; // 注意别用 #clipCover —— 那条 CSS 是 display:none
    cover.style.cssText = "position:absolute;left:0;top:0;width:60px;height:40px;background:#3af;z-index:5";
    document.getElementById("clipBox").appendChild(cover);
  });
  const clipCovered = await page.evaluate(() => ({ five: window.__focusCoverSample(document.getElementById("clipBtn")) }));
  assert.match(clipCovered.five, /左上@|左下@/, `裁剪框内被压住仍要报，实得「${clipCovered.five}」`);
  assert.doesNotMatch(clipCovered.five, /右上@|右下@/, `被裁掉的右侧不该报，实得「${clipCovered.five}」`);

  // 6：小到 4px 的元素也不能因为「四角都落在圆角外」被判红
  await page.evaluate(() => {
    const btn = document.getElementById("btn");
    btn.style.width = "6px";
    btn.style.height = "6px";
    btn.style.borderRadius = "3px";
  });
  const tiny = await read();
  assert.equal(tiny.five, "", `极小圆角按钮不该误报，实得「${tiny.five}」`);

  await browser.close();
  process.stdout.write("PASS 五点遮挡采样：右侧被压报右上/右下、无覆盖判绿、祖先豁免、裁剪豁免（框内仍报）、极小圆角不误报\n");
}

main().catch((error) => {
  process.stderr.write(`FAIL ${error?.stack || error}\n`);
  process.exit(1);
});
