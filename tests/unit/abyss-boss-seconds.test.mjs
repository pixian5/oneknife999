// 0.11.336 首领战时间预算工具（tools/abyss-boss-seconds.mjs）契约。
//
// 背景：0.11.335 分段实测证明深层「药清=0、死清=0」——药和死全部发生在首领战段，
// 首领战 45–51 秒要灌 9–14 瓶而携带上限只有 5 瓶。重标定的第一步是一个只读预算口径：
// 用「净对首领 DPS」和「时长预算」反推每层该写的 `bossTuning[f].hp`。
//
// 这里守四件事：
//   1) 工具跑得动、表头齐全（层 / 系数 / 表HP / 实体HP / 秒@DPS / 建议系数 / 建议表HP / 表攻 / 实体攻）；
//   2) 换算自洽：实体HP = round(表HP × abyssMultipliers(f).hp)，秒 = 实体HP / DPS；
//   3) 反解自洽：按建议表HP 重算，时长应落回预算（±1 秒，取整误差）；
//   4) 与实测对得上：F305 在默认 DPS 6500 下算出的时长必须落在 0.11.335 实测的 45–51 秒窗内。
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { buildAbyssMap } from "../../game/src/maps.js";
import { abyssMultipliers } from "../../game/src/endgame.js";

const TOOL = "tools/abyss-boss-seconds.mjs";
const run = (args) => execFileSync(process.execPath, [TOOL, ...args], { encoding: "utf8" });

// 解析一行明细：层 系数 表HP 实体HP 秒@DPS 建议系数 建议表HP 表攻 实体攻 标记
const parseRow = (line) => {
  const cells = line.trim().split(/\s+/);
  assert.equal(cells[0].startsWith("F"), true, `明细行应以 F<层> 开头：${line}`);
  return {
    floor: Number(cells[0].slice(1)),
    scale: Number(cells[1]),
    tableHp: Number(cells[2]),
    entityHp: Number(cells[3]),
    seconds: Number(cells[4]),
    wantScale: Number(cells[5]),
    wantTableHp: Number(cells[6]),
    tableAttack: Number(cells[7]),
    entityAttack: Number(cells[8]),
    flag: cells.slice(9).join(" ")
  };
};

test("首领战预算工具：表头齐全且逐层一行", () => {
  const out = run(["--from=303", "--to=307", "--detail"]);
  for (const column of ["层", "系数", "表HP", "实体HP", "秒@DPS", "建议系数", "建议表HP", "表攻", "实体攻"]) {
    assert.ok(out.includes(column), `表头缺少「${column}」列`);
  }
  const rows = out
    .split("\n")
    .filter((line) => /^F\d+\s/.test(line.trim()))
    .map(parseRow);
  assert.equal(rows.length, 5, "F303–F307 应有 5 行明细");
  assert.deepEqual(
    rows.map((row) => row.floor),
    [303, 304, 305, 306, 307]
  );
});

test("首领战预算工具：实体HP / 秒数与地图数据同源", () => {
  const out = run(["--from=295", "--to=330", "--detail"]);
  const rows = out
    .split("\n")
    .filter((line) => /^F\d+\s/.test(line.trim()))
    .map(parseRow);
  assert.equal(rows.length, 36);
  for (const row of rows) {
    const map = buildAbyssMap(row.floor);
    const mult = abyssMultipliers(row.floor);
    assert.equal(row.tableHp, map.boss.hp, `F${row.floor} 表HP 应等于 buildAbyssMap 的 boss.hp`);
    assert.equal(row.entityHp, Math.round(map.boss.hp * mult.hp), `F${row.floor} 实体HP 应乘深渊 hp 成长`);
    assert.ok(Math.abs(row.seconds - row.entityHp / 6500) < 0.06, `F${row.floor} 秒数应为 实体HP/6500`);
    // 超预算层：建议值必须低于现值；未超预算层反过来允许建议值更高（预算更宽松）。
    if (row.flag.includes("超预算")) {
      assert.ok(row.wantTableHp < row.tableHp, `F${row.floor} 已超预算，建议表HP 必须低于现值`);
    } else {
      assert.ok(row.wantTableHp >= row.tableHp, `F${row.floor} 未超预算时建议表HP 不应低于现值`);
    }
  }
});

test("首领战预算工具：按建议表HP 重算应落回预算", () => {
  const out = run(["--from=295", "--to=330", "--detail", "--target=35"]);
  const rows = out
    .split("\n")
    .filter((line) => /^F\d+\s/.test(line.trim()))
    .map(parseRow);
  for (const row of rows) {
    const mult = abyssMultipliers(row.floor);
    const secondsAfter = (row.wantTableHp * mult.hp) / 6500;
    assert.ok(Math.abs(secondsAfter - 35) <= 1, `F${row.floor} 按建议值重算应≈35s，实得 ${secondsAfter.toFixed(1)}s`);
  }
});

test("首领战预算工具：F305 重标定后落在 34 秒预算（历史锚 45–51s 已随 0.11.337 废止）", () => {
  // 0.11.336 时这条测试用「F305 = 45–51s」当锚，校验 DPS=6500 与实测一致；
  // 0.11.337 把 F297–F330 首领战压到 34s（整十层 38s）后，该窗口已不成立，
  // 锚改成「新预算 34s±1.5s」——它同时守住两件事：工具换算没坏、重标定没被悄悄回滚。
  const out = run(["--from=305", "--to=305", "--detail"]);
  const row = out
    .split("\n")
    .filter((line) => /^F305\s/.test(line.trim()))
    .map(parseRow)[0];
  assert.ok(row, "应输出 F305 明细");
  assert.ok(row.seconds >= 32.5 && row.seconds <= 35.5, `F305 预算时长 ${row.seconds}s 应落在 34s±1.5s（0.11.337 重标定后口径）`);
  assert.ok(!row.flag.includes("超预算"), "F305 重标定后不应再标记超预算");
});

test("重标定后 F297–F330 首领战时长预算成立（非整十 34s±2 / 整十 38s±2）", () => {
  // 0.11.337 的设计约束：深层最后四段循环的首领战时长必须压进预算，
  // 否则 0.11.335 量到的「药清=0、死清=0、药水不够喝」会原样复发。
  // 整十层保留 38 秒尖点（三阶段回响），非整十层 34 秒。
  const out = run(["--from=297", "--to=330", "--detail", "--target=35"]);
  const rows = out
    .split("\n")
    .filter((line) => /^F\d+\s/.test(line.trim()))
    .map(parseRow);
  assert.equal(rows.length, 34, "F297–F330 应有 34 行");
  for (const row of rows) {
    const isTen = row.floor % 10 === 0;
    const want = isTen ? 38 : 34;
    assert.ok(
      Math.abs(row.seconds - want) <= 2,
      `F${row.floor} 首领战 ${row.seconds}s 应落在 ${want}s±2（${isTen ? "整十层尖点" : "非整十层"}）`
    );
    // 整十层是尖点，必须比紧邻的非整十层更长，尖点不允许被抹平。
    if (isTen) {
      const prev = rows.find((item) => item.floor === row.floor - 1);
      assert.ok(prev && row.seconds > prev.seconds, `F${row.floor} 整十层尖点必须长于 F${row.floor - 1}`);
    }
  }
});
