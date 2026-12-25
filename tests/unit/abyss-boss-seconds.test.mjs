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

test("首领战预算工具：F305 默认口径与实测窗口一致（45–51s）", () => {
  const out = run(["--from=305", "--to=305", "--detail"]);
  const row = out
    .split("\n")
    .filter((line) => /^F305\s/.test(line.trim()))
    .map(parseRow)[0];
  assert.ok(row, "应输出 F305 明细");
  assert.ok(
    row.seconds >= 45 && row.seconds <= 51,
    `F305 预算时长 ${row.seconds}s 应落在 0.11.335 实测窗口 45–51s 内（否则 DPS 锚已失效）`
  );
  assert.ok(row.flag.includes("超预算"), "F305 当前配置应标记超预算");
});
