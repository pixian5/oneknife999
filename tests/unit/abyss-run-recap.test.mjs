// 0.11.325：离开深层的「本趟回顾」文案（纯函数侧）：祝福明细与投入小结算。
import test from "node:test";
import assert from "node:assert/strict";
import { blessingLine, runStatsLine } from "../../game/src/abyss-run-recap.js";

test("blessingLine：名字×层数依次列出，未知 id / 0 层不占位", () => {
  assert.equal(
    blessingLine([
      { id: "tough", stacks: 2 },
      { id: "edge", stacks: 1 }
    ]),
    "坚韧×2 · 锋锐×1"
  );
  assert.equal(
    blessingLine([
      { id: "nope", stacks: 2 },
      { id: "edge", stacks: 0 }
    ]),
    "本趟没拿祝福"
  );
  assert.equal(blessingLine(null), "本趟没拿祝福");
});

test("blessingLine：超过 8 张折成「另 N 张」，避免窄屏换行压字", () => {
  const many = ["edge", "haste", "focus", "tough", "iron", "regen", "greed", "insight", "swift", "pouch"].map((id) => ({
    id,
    stacks: 1
  }));
  const line = blessingLine(many);
  assert.equal(line.split(" · ").length, 9, `前 8 项 + 剩余项：${line}`);
  assert.match(line, /另 2 张/);
});

test("runStatsLine：清层数与层均、深层死亡都按本趟行程口径", () => {
  assert.equal(runStatsLine({}), "", "没有任何记录时不写成「本趟清层 0 层」");
  assert.equal(runStatsLine({ abyssFloors: 2 }), "本趟清层 2 层", "不足 3 层不报层均（样本太短）");
  const line = runStatsLine({ abyssFloors: 4, abyssSec: 600, deaths: 9, abyssDeathsAt: 6 });
  assert.match(line, /本趟清层 4 层/);
  assert.match(line, /层均 150 秒/);
  assert.match(line, /深层死亡 3 次/);
});
