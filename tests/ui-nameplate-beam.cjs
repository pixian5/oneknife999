// 0.11.95：血条与掉落光柱是玩家最常看的两样东西，此前**一条绘制层断言都没有**——
// 血条压在血量数字上、光柱高度改错、橙色不再最高，全都只能靠人眼看截图。
// 0.11.92 给 tooltip 加过只读布局探针（`__ONEKNIFE_TOOLTIP_PROBE__`），这里沿用同一模式：
// 探针默认关闭，显式打开后才写几何；用例据此断言「血条在铭牌里面」「光柱高度按品质单调」，
// 再用 canvas 像素确认这些东西真的被画出来了（不是只算了个数）。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { enterGame, waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";

// 与 game/src/render.js 的 QUALITY_BEAM 一致：白 < 蓝 < 紫 < 橙。
const EXPECTED_BEAM = { white: 24, blue: 32, purple: 44, orange: 58 };

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const context = await browser.newContext({ viewport: { width: 900, height: 700 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await enterGame(page, BASE_URL);
  await waitForDeferredCss(page);

  await page.evaluate(async () => {
    const api = window.__ONEKNIFE_E2E__;
    window.__ONEKNIFE_DRAW_PROBE__ = true;
    if (api.maps?.load) await api.maps.load("stage_012");
    api.testApi.loadMap("stage_012", 900, 700, true);
  });

  // ── 第一段：铭牌血条 ────────────────────────────────────────────────
  // 普通怪（绿）与首领（红）各测一次：两者只有颜色与铭牌宽度不同，几何必须一致。
  const plates = [];
  for (const want of ["normal", "boss"]) {
    const row = await page.evaluate(async (kind) => {
      const api = window.__ONEKNIFE_E2E__;
      const st = api.testApi.state();
      const pick = kind === "boss" ? st.entities.find((e) => e.boss && e.alive) : st.entities.find((e) => !e.boss && !e.elite && e.alive);
      if (!pick) return { kind, error: "地图里找不到可用的怪物" };
      // 血量拉成可辨认的比例，顺便让铭牌签名变化、强制重画（缓存会命中旧几何）。
      pick.hp = Math.max(1, Math.round(pick.maxHp * 0.5));
      // 挪到玩家旁边：视野外的怪不画铭牌，探针会被其它怪占住，断言就抓错人。
      pick.x = st.player.x + 70;
      pick.y = st.player.y + 30;
      globalThis.__ONEKNIFE_PLATES__ = Object.create(null);
      api.testApi.renderAll();
      let plate = globalThis.__ONEKNIFE_PLATES__[pick.id];
      for (let i = 0; i < 10 && !plate?.pos; i += 1) {
        await new Promise((resolve) => setTimeout(resolve, 60));
        api.testApi.renderAll();
        plate = globalThis.__ONEKNIFE_PLATES__[pick.id];
      }
      if (!plate?.pos) return { kind, error: "铭牌探针为空（drawNameplate 没跑）" };
      // 铭牌是离屏缓存 + drawImage：世界坐标 − 相机，再按「画布像素 / 可见世界宽」换算。
      const canvas = document.querySelector("#gameCanvas");
      const meta = api.meta();
      const world = api.modules.render.worldView();
      const pos = plate.pos;
      const view = meta.camera;
      const toPx = canvas.width / world.visibleW;
      const px = Math.round((pos.x - view.x) * toPx);
      const py = Math.round((pos.y - view.y) * toPx);
      const pw = Math.round(pos.width * toPx);
      const ph = Math.round(pos.height * toPx);
      const data = canvas.getContext("2d").getImageData(Math.max(0, px), Math.max(0, py), Math.max(1, pw), Math.max(1, ph)).data;
      // 血条填充色 #8fc7a2（普通）/ #f16d66（首领），容差取 60 吸收缩放与描边混色。
      const want = plate.boss ? [241, 109, 102] : [143, 199, 162];
      let hits = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (Math.abs(data[i] - want[0]) < 60 && Math.abs(data[i + 1] - want[1]) < 60 && Math.abs(data[i + 2] - want[2]) < 60) hits += 1;
      }
      return { kind, name: pick.name, plate, rect: { px, py, pw, ph }, hits };
    }, want);
    plates.push(row);
  }

  for (const row of plates) {
    assert.equal(row.error, undefined, `${row.kind}：${row.error}`);
    const p = row.plate;
    const label = `${p.name}（${row.kind}）`;

    // ① 血条整条必须在铭牌里，且不能贴死底边（描边是 1px，贴边会糊成一条线）。
    assert.ok(
      p.barTop + p.barHeight <= p.plateHeight - 2,
      `${label}：血条底 ${p.barTop + p.barHeight} 距铭牌底 ${p.plateHeight} 不足 2px，会糊在描边上`
    );
    // ② 血条不能压到上面那行血量数字（8px 字，baseline 在 hpTextBaseline）。
    assert.ok(p.barTop - p.hpTextBaseline >= 3, `${label}：血条顶 ${p.barTop} 贴着血量数字（baseline ${p.hpTextBaseline}）`);
    // ③ 左右内边必须对称，否则血条会顶到一侧描边。
    assert.equal(p.barLeft, p.plateWidth - p.barRight, `${label}：血条左右内边不对称（左 ${p.barLeft} / 右 ${p.plateWidth - p.barRight}）`);
    // ④ 半血时填充宽度正好是槽宽的一半，误差 1px 内。
    const slot = p.plateWidth - 14;
    assert.ok(
      Math.abs(p.barFillWidth - slot * p.hpRatio) <= 1,
      `${label}：血量 ${Math.round(p.hpRatio * 100)}% 时填充 ${p.barFillWidth}px，应为 ${Math.round(slot * p.hpRatio)}px`
    );
    // ⑤ 破甲提示行（有才画）不能越出离屏画布底部。
    if (p.armorBreakBaseline !== null) {
      const gap = p.totalHeight - p.padTop - p.armorBreakBaseline;
      assert.ok(gap >= 4, `${label}：破甲行基线距画布底只有 ${gap}px，会被裁掉`);
    }
    // ⑥ 像素兜底：铭牌区域真的出现了血条色，不是只算了个数。
    assert.ok(row.hits > 20, `${label}：铭牌区域几乎没有血条色像素（hits=${row.hits}），血条没画出来`);
  }

  // ── 第二段：掉落光柱 ────────────────────────────────────────────────
  const beams = [];
  for (const [quality, color] of [
    ["white", "#d8e2dc"],
    ["blue", "#7fb8e8"],
    ["purple", "#c58fe8"],
    ["orange", "#f0a04b"],
    ["", "#d8e2dc"]
  ]) {
    const row = await page.evaluate(
      async ({ quality, color }) => {
        const api = window.__ONEKNIFE_E2E__;
        const st = api.testApi.state();
        const player = st.player;
        st.drops = [
          {
            id: "probe-drop",
            name: "探针掉落",
            quality: quality || undefined,
            color,
            x: player.x,
            y: player.y,
            slot: "weapon",
            power: 1
          }
        ];
        globalThis.__ONEKNIFE_DROP__ = null;
        api.testApi.renderAll();
        const beam = globalThis.__ONEKNIFE_DROP__;
        if (!beam) return { quality, error: "光柱探针为空（drawDrop 没跑）" };
        const canvas = document.querySelector("#gameCanvas");
        const meta = api.meta();
        const world = api.modules.render.worldView();
        const view = meta.camera;
        const toPx = canvas.width / world.visibleW;
        // 光柱从 drop.y 向上画 beamHeight，居中宽 14 以内；取光柱下三分之一（颜色最实的部分）。
        const px = Math.round((beam.x - 7 - view.x) * toPx);
        const pw = Math.round(14 * toPx);
        const py = Math.round((beam.y - beam.beamHeight / 3 - view.y) * toPx);
        const ph = Math.max(1, Math.round((beam.beamHeight / 3) * toPx));
        const data = canvas.getContext("2d").getImageData(Math.max(0, px), Math.max(0, py), Math.max(1, pw), ph).data;
        let lit = 0;
        for (let i = 0; i < data.length; i += 4) {
          if (data[i] + data[i + 1] + data[i + 2] > 90) lit += 1;
        }
        return { quality: quality || "(未知)", beam, lit };
      },
      { quality, color }
    );
    beams.push(row);
  }

  for (const row of beams) {
    assert.equal(row.error, undefined, `${row.quality}：${row.error}`);
    const label = `${row.quality} 光柱`;
    const expected = EXPECTED_BEAM[row.quality] ?? EXPECTED_BEAM.white;
    assert.equal(row.beam.beamHeight, expected, `${label} 高度 ${row.beam.beamHeight}，应为 ${expected}`);
    assert.equal(row.beam.beamWidth, row.quality === "orange" ? 14 : 10, `${label} 宽度 ${row.beam.beamWidth}，橙色应 14、其余 10`);
    assert.ok(row.lit > 10, `${label} 区域内几乎没有亮像素（lit=${row.lit}），光柱没画出来`);
  }

  // 品质越高越显眼：白 < 蓝 < 紫 < 橙 严格递增，橙色必须是最高最宽的。
  const order = ["white", "blue", "purple", "orange"].map((q) => EXPECTED_BEAM[q]);
  for (let i = 1; i < order.length; i += 1) {
    assert.ok(order[i] > order[i - 1], `光柱高度必须按品质递增，${i} 档没涨`);
  }
  // 未知品质必须回退到白档，不然新品质一加就是 0 高（完全不可见）。
  const unknown = beams.find((row) => row.quality === "(未知)");
  assert.equal(unknown.beam.beamHeight, EXPECTED_BEAM.white, "未知品质没有回退到白档高度");
  assert.equal(unknown.beam.beamWidth, EXPECTED_BEAM.white === 24 ? 10 : 10, "未知品质没有回退到普通宽度");

  assert.equal(errors.length, 0, `页面报错：${errors.join(" | ")}`);
  await context.close();
  await browser.close();
  console.log(
    `[nameplate-beam] PASS：${plates.map((r) => `${r.plate.name} 血条 ${Math.round(r.plate.barFillWidth)}/${r.plate.plateWidth - 14}px`).join("、")}；` +
      `光柱 ${beams.map((r) => `${r.quality} ${r.beam.beamHeight}×${r.beam.beamWidth}`).join("、")}`
  );
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
