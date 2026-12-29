// 0.11.450：闸门口径分档（快速 4 种子 / 夜间 10 种子）。
// 背景：每次发版都跑两套 10 种子 deep-band 要 ~86s，而 4 种子在 311–330 段的结论与 10 种子一致
// （主力 +0.33、混合 +0.10）；差别集中在极端种子，够不上每天付两次。于是闸门默认快速档，
// 夜间用 deep:band:night 覆盖，并把「严格口径」留一个环境变量开关。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const preflight = readFileSync(new URL("../../tools/release-preflight.mjs", import.meta.url), "utf8");
const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"));

test("闸门默认快速档，严格口径由 ONEKNIFE_DEEP_BAND_NIGHT=1 切到夜间档", () => {
  assert.match(preflight, /ONEKNIFE_DEEP_BAND_NIGHT/, "要有环境变量开关");
  assert.match(preflight, /deepBandNight \? "deep:band:night" : "deep:band:fast"/, "默认必须是快速档，否则省不了时间");
  assert.match(preflight, /deep:band:mix:fast/, "混合口径也要走快速档");
});

test("三套脚本存在且种子数分层（4 / 4 / 10）", () => {
  assert.match(pkg.scripts["deep:band:fast"], /--seeds=4/, "快速档主力 = 4 种子");
  assert.match(pkg.scripts["deep:band:mix:fast"], /--seeds=4/, "快速档混合 = 4 种子");
  assert.match(pkg.scripts["deep:band:night"], /--seeds=10/, "夜间档 = 10 种子");
});
