const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame, waitForDeferredCss } = require("./game-entry.cjs");

// 铭牌可读性回归（0.4.2，P0-3）：
// 把 0.4.1 的插桩检测固化为常驻用例。在页面里包装 CanvasRenderingContext2D 的
// fillText / arc，按采样窗口记录绘制顺序，断言三件事：
//   1) 飘字（数字类 fillText）不会在铭牌之后绘制并命中铭牌矩形（0.4.1 的主 bug）；
//   2) 特效环（r ≥ 16 的 arc）不会在铭牌之后绘制并命中铭牌（移除小半径的移动目标圈，r=13）；
//   3) 铭牌之间互不遮挡（0.4.2 阶梯避让生效；容许极少量 3 级台阶仍不够的贴脸场景）。
// 0.10.34：铭牌缓存后 fillText 只在重建时发生，plate 计数按重建次数解释。
const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAMPLE_MS = 900;
const RUN_SECONDS = Number(process.env.ONEKNIFE_NAMEPLATE_SECONDS || 6);
// 0.11.46：原来靠「按死 D 走 2.3 秒 + 固定采样 6 秒」凑战斗场景，机器一忙就走不到怪、
// 采样窗口里一次伤害都没打出来，实测首跑 floats=0 直接红（plates=18 说明怪已经画在屏幕上）。
// 改成：进场走统一 helper，把玩家直接挪到怪群质心旁，再按「采到足够飘字/铭牌重建」的条件收工。
const MIN_SAMPLE_MS = Number(process.env.ONEKNIFE_NAMEPLATE_MIN_MS || 6000);
const MAX_SAMPLE_MS = Number(process.env.ONEKNIFE_NAMEPLATE_MAX_MS || 24000);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));

  // 插桩必须在游戏脚本加载前注入。
  await page.addInitScript(() => {
    window.__PLATE_AUDIT__ = { ops: [], report: null };
    const proto = CanvasRenderingContext2D.prototype;
    const fillText = proto.fillText;
    const arc = proto.arc;
    proto.fillText = function (text, x, y) {
      window.__PLATE_AUDIT__.ops.push({
        kind: "text",
        order: window.__PLATE_AUDIT__.ops.length,
        text: String(text),
        x,
        y,
        font: this.font
      });
      return fillText.apply(this, arguments);
    };
    proto.arc = function (x, y, radius) {
      window.__PLATE_AUDIT__.ops.push({ kind: "ring", order: window.__PLATE_AUDIT__.ops.length, x, y, radius });
      return arc.apply(this, arguments);
    };
    window.__PLATE_AUDIT__.collect = () => {
      const ops = window.__PLATE_AUDIT__.ops;
      window.__PLATE_AUDIT__.ops = [];
      // 铭牌矩形：以「Lv.x 名字」这一行为锚点，反推整块铭牌带（top+11 为名字基线）。
      const plates = [];
      const floats = [];
      const rings = [];
      for (const op of ops) {
        if (op.kind === "text") {
          const size = Number(/(\d+)px/.exec(op.font)?.[1] || 10);
          if (/^Lv\.\d+/.test(op.text)) plates.push({ ...op, size, rect: textRect(op, size) });
          else if (/^[+-]?\d+(\.\d+)?(%|s)?$/.test(op.text.trim())) floats.push({ ...op, size, rect: textRect(op, size) });
        } else if (op.radius >= 16)
          rings.push({ ...op, rect: { left: op.x - op.radius, top: op.y - op.radius, right: op.x + op.radius, bottom: op.y + op.radius } });
      }
      const intersects = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      const hits = { floatOnPlate: 0, ringOnPlate: 0, plateOnPlate: 0 };
      for (const plate of plates) {
        for (const float of floats) if (float.order > plate.order && intersects(float.rect, plate.rect)) hits.floatOnPlate += 1;
        for (const ring of rings) if (ring.order > plate.order && intersects(ring.rect, plate.rect)) hits.ringOnPlate += 1;
      }
      for (let i = 0; i < plates.length; i += 1)
        for (let j = i + 1; j < plates.length; j += 1) if (intersects(plates[i].rect, plates[j].rect)) hits.plateOnPlate += 1;
      return { plates: plates.length, floats: floats.length, rings: rings.length, hits };
      function textRect(op, size) {
        const width = op.text.length * size * 0.78;
        return { left: op.x - width / 2, top: op.y - size - 2, right: op.x + width / 2, bottom: op.y + 3 };
      }
    };
  });

  // 0.10.59：进场统一走 helper（等 E2E 桥、首帧、deferred CSS），不再用 500ms 猜启动完成。
  await enterGame(page, BASE_URL);
  await waitForDeferredCss(page);

  // 场景：先直行进入出生点右侧的怪群（贴脸聚集是铭牌遮挡的高发场景），
  // 再小幅度左右交错聚怪，持续普攻产生飘字与特效环。
  // 普攻默认键为 X（0.3.2 键位系统），不要用旧版的 J。
  // 0.11.46：把玩家挪到「邻居最多的那只怪」旁 36px（贴脸但不重叠），保证采样窗口里一定在交战。
  const scene = await page.evaluate(() => {
    const s = window.__ONEKNIFE_E2E__.modules.runtime.state;
    const enemies = s.entities.filter((item) => item.alive && !item.friendly && !item.npc && !item.boss);
    if (!enemies.length) return null;
    let best = enemies[0];
    let bestCount = -1;
    for (const item of enemies) {
      const count = enemies.filter((other) => (other.x - item.x) ** 2 + (other.y - item.y) ** 2 <= 120 * 120).length;
      if (count > bestCount) {
        bestCount = count;
        best = item;
      }
    }
    s.player.x = best.x - 36;
    s.player.y = best.y;
    s.player.autoAttackId = best.id;
    return { enemies: enemies.length, cluster: bestCount, target: best.id, x: Math.round(best.x), y: Math.round(best.y) };
  });
  assert.ok(scene, "第 1 关没有可交战的普通怪");
  process.stdout.write(`NAMEPLATE SCENE ${JSON.stringify(scene)}\n`);
  const autoAttack = () =>
    page.evaluate(() => (window.__autoAttack = setInterval(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "x" })), 620)));
  await autoAttack();
  const deadline = Date.now() + MAX_SAMPLE_MS;
  let toggle = true;
  const totals = { plates: 0, floats: 0, rings: 0, floatOnPlate: 0, ringOnPlate: 0, plateOnPlate: 0 };
  const started = Date.now();
  while (Date.now() < deadline) {
    // 小幅左右交错保持「聚怪 + 贴脸」，幅度比原来小，避免走出怪群范围。
    await page.keyboard.down(toggle ? "d" : "a");
    await sleep(200);
    await page.keyboard.up(toggle ? "d" : "a");
    toggle = !toggle;
    const sample = await page.evaluate(() => window.__PLATE_AUDIT__.collect());
    for (const key of Object.keys(totals)) totals[key] += sample[key] || 0;
    const elapsed = Date.now() - started;
    // 条件收工：至少采够一个 RUN_SECONDS 窗口，且飘字/铭牌重建都已覆盖战斗，才提前结束。
    if (elapsed >= RUN_SECONDS * 1000 && elapsed >= MIN_SAMPLE_MS && totals.floats > 10 && totals.plates > 10) break;
  }
  await page.evaluate(() => clearInterval(window.__autoAttack));

  const endLogs = await page.evaluate(() => window.__ONEKNIFE_E2E__?.snapshot()?.logs.slice(-3));
  process.stdout.write(`NAMEPLATE LOGS ${JSON.stringify(endLogs)}\n`);
  process.stdout.write(`NAMEPLATE AUDIT ${JSON.stringify(totals)}\n`);
  assert.equal(errors.length, 0, `页面异常：${errors.join(" | ")}`);
  assert.ok(
    totals.floats > 10,
    `采样内飘字过少（${totals.floats}），场景未覆盖战斗（scene=${JSON.stringify(scene)}，采样 ${Math.round((Date.now() - started) / 1000)}s）`
  );
  // 0.10.34 起铭牌按实体签名缓存：稳态帧只 drawImage 缓存画布，只有签名变化才重新 fillText。
  // 这里采到的 Lv 文本是缓存重建次数，不再等于每帧铭牌数；仍要求多次重建覆盖怪群。
  assert.ok(totals.plates > 10, `采样内铭牌重建过少（${totals.plates}），场景未覆盖怪群`);
  assert.equal(totals.floatOnPlate, 0, `飘字压铭牌 ${totals.floatOnPlate} 次（0.4.1 回归）`);
  assert.equal(totals.ringOnPlate, 0, `特效环压铭牌 ${totals.ringOnPlate} 次`);
  assert.equal(totals.plateOnPlate, 0, `铭牌互压 ${totals.plateOnPlate} 次（阶梯避让失效或 3 级台阶不够）`);
  process.stdout.write("ALL NAMEPLATE READABILITY TESTS PASSED\n");
  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
