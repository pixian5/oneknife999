// 0.11.28 契约：危险区预警读数按「危险区自带 telegraph」换算，不再把 1.2 秒写死。
// 背景：深层 sting（F301+，DEEP_STING_POLICY.telegraph = 1.8）沿用 1.2 秒公式时，
// 前 0.6 秒透明度为负（canvas 对非法 rgba 静默沿用上一个颜色），倒计时环扫过 1.5 圈。
// 这层只影响可读性，不改任何伤害数值——所以必须锁住「1.2 秒的旧危险区逐位不变」。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  DEFAULT_HAZARD_TELEGRAPH,
  MIN_HAZARD_ALPHA,
  hazardTelegraph,
  hazardFadeIn,
  hazardRingProgress
} from "../../game/src/hazard-telegraph.js";

const mainSrc = readFileSync(new URL("../../game/src/main.js", import.meta.url), "utf8");
const renderSrc = readFileSync(new URL("../../game/src/render.js", import.meta.url), "utf8");
const abilitySrc = readFileSync(new URL("../../game/src/monster-abilities.js", import.meta.url), "utf8");

test("默认预警 1.2 秒，旧危险区（毒爆/雷暴/亡语毒区）不受影响", () => {
  assert.equal(DEFAULT_HAZARD_TELEGRAPH, 1.2);
  assert.equal(hazardTelegraph({}), 1.2);
  assert.equal(hazardTelegraph({ telegraph: 1.8 }), 1.8);
});

test("1.2 秒口径与旧公式逐位一致：透明度 1-life/1.2、圆环 life/1.2", () => {
  for (const life of [1.2, 0.9, 0.6, 0.3, 0]) {
    assert.equal(hazardFadeIn(life, 1.2), 1 - life / 1.2);
    assert.equal(hazardRingProgress(life, 1.2), life / 1.2);
  }
  assert.equal(hazardFadeIn(0.6, 1.2), 0.5);
  assert.equal(hazardRingProgress(0.6, 1.2), 0.5);
});

test("1.8 秒预警不出现负透明度，且首帧为 0、引爆前为 1", () => {
  assert.equal(hazardFadeIn(1.8, 1.8), 0);
  assert.ok(Math.abs(hazardFadeIn(1.2, 1.8) - 1 / 3) < 1e-12);
  assert.equal(hazardFadeIn(0, 1.8), 1);
  for (let life = 1.8; life >= -0.2; life -= 0.05) {
    const alpha = hazardFadeIn(life, 1.8);
    assert.ok(alpha >= 0 && alpha <= 1, `alpha 越界：life=${life.toFixed(2)} α=${alpha}`);
  }
});

test("0.11.31 预警首帧即可见：透明度地板 0.4，引爆前仍到 1", () => {
  // 渲染层公式：地板 + (1 - 地板) × hazardFadeIn；与 game/src/render.js 保持一致。
  const warn = (life, telegraph) => MIN_HAZARD_ALPHA + (1 - MIN_HAZARD_ALPHA) * hazardFadeIn(life, telegraph);
  assert.equal(MIN_HAZARD_ALPHA, 0.4);
  // 首帧：旧实现 0，现在 0.4；1.2 秒与 1.8 秒一致。
  assert.equal(warn(1.2, 1.2), 0.4);
  assert.equal(warn(1.8, 1.8), 0.4);
  // 中点：地板 + 0.6 × 进度。
  assert.ok(Math.abs(warn(0.6, 1.2) - 0.7) < 1e-12);
  // 引爆前仍严格到 1，不会因为地板压低最终亮度。
  assert.equal(warn(0, 1.2), 1);
  assert.equal(warn(0, 1.8), 1);
  // 单调不降。
  let last = 0;
  for (let life = 1.2; life >= 0; life -= 0.1) {
    const alpha = warn(life, 1.2);
    assert.ok(alpha >= last - 1e-9, "预警透明度必须单调不降");
    assert.ok(alpha >= 0.4 && alpha <= 1, `透明度越界：${alpha}`);
    last = alpha;
  }
  // 异常入参不把 NaN 送进 canvas。
  for (const bad of [NaN, undefined, "x", Infinity]) assert.ok(Number.isFinite(warn(bad, 1.2)));
});

test("1.8 秒倒计时环从满环单调降到 0，不会扫过 1.5 圈", () => {
  assert.equal(hazardRingProgress(1.8, 1.8), 1);
  assert.ok(Math.abs(hazardRingProgress(1.2, 1.8) - 2 / 3) < 1e-12);
  assert.equal(hazardRingProgress(0, 1.8), 0);
  let last = 2;
  for (let life = 1.8; life >= 0; life -= 0.1) {
    const p = hazardRingProgress(life, 1.8);
    assert.ok(p <= last + 1e-9, "环进度必须单调不增");
    assert.ok(p >= 0 && p <= 1, `进度越界：${p}`);
    last = p;
  }
});

test("异常入参回落默认值，不让 NaN 进 canvas", () => {
  for (const bad of [undefined, null, 0, -1, "x", NaN, Infinity]) assert.equal(hazardTelegraph({ telegraph: bad }), 1.2);
  assert.equal(hazardFadeIn(NaN, 1.2), 1);
  assert.equal(hazardRingProgress(NaN, 1.2), 0);
  // 递减中的 life 不能当作分母：telegraph 缺省时只看字段，不看 life
  assert.equal(hazardTelegraph({ life: 0.2 }), 1.2);
});

test("spawnHazard 把预警总时长一并存进危险区", () => {
  // 0.11.235：震地追踪复用 spawnHazard，预警时长改为 opts.telegraph 优先、缺省回落到地图形态值。
  assert.match(mainSrc, /target\.life = Number\(opts\.telegraph\) \|\| Number\(def\.hazardTelegraph\) \|\| 1\.2;/);
  assert.match(mainSrc, /target\.telegraph = target\.life;/);
});

test("雷暴 / 精英毒爆 / 亡语毒区三类旧危险区显式带 telegraph=1.2", () => {
  const stormBlock = mainSrc.slice(mainSrc.indexOf('kind: "storm"') - 260, mainSrc.indexOf('kind: "storm"'));
  assert.match(stormBlock, /telegraph: 1\.2,/);
  assert.match(mainSrc, /damage: Math\.max\(6, Math\.round\(target\.attack \* 0\.35\)\),\n      life: 1\.2,\n      telegraph: 1\.2,/);
  assert.match(abilitySrc, /telegraph: p\.delay \?\? 1\.2,/);
});

test("drawHazards 不再出现硬编码 1.2 的换算", () => {
  const start = renderSrc.indexOf("export function drawHazards()");
  const block = renderSrc.slice(start, renderSrc.indexOf("export function drawHealZones()", start));
  assert.ok(start > 0, "找不到 drawHazards");
  assert.ok(!/\/\s*1\.2\b/.test(block), "drawHazards 里仍有 /1.2 硬编码");
  assert.ok(!/1\.2\s*-\s*h\.life/.test(block), "drawHazards 里仍有 (1.2 - life) 硬编码");
  assert.match(block, /const telegraph = hazardTelegraph\(h\);/);
  assert.match(block, /MIN_HAZARD_ALPHA \+ \(1 - MIN_HAZARD_ALPHA\) \* hazardFadeIn\(h\.life, telegraph\)/);
  assert.match(block, /hazardRingProgress\(h\.life, telegraph\)/);
});
