// 纯函数单元测试：存档版本迁移表（persist.js）。运行方式：npm run test:unit
// persist.js 只在函数体内访问 localStorage，因此可直接在 Node 中导入。
import test from "node:test";
import assert from "node:assert/strict";
import { CURRENT_SAVE_VERSION, migrateSave } from "../../game/src/persist.js";

test("migrateSave：v2 旧档（无 saveVersion）迁移到当前版本并记录等级下限", () => {
  const legacy = { classId: "warrior", currentMapId: "red_sand_desert", player: { level: 16, gold: 999 }, inventory: [], mapProgress: {} };
  const result = migrateSave(legacy);
  assert.ok(result, "v2 存档应能迁移");
  assert.equal(result.migrated, true);
  assert.equal(result.fromVersion, 2);
  assert.equal(result.saved.saveVersion, CURRENT_SAVE_VERSION);
  assert.equal(result.saved.player.migrationLevelFloor, 16, "等级下限应取旧档等级");
  assert.equal(result.saved.player.gold, 999, "迁移不应丢失原有字段");
});

test("migrateSave：v2 旧档缺少等级时等级下限回退为 1", () => {
  const result = migrateSave({ classId: "mage", player: { gold: 0 } });
  assert.equal(result.saved.player.migrationLevelFloor, 1);
});

test("migrateSave：当前版本存档不做迁移但会归一版本号", () => {
  const current = { saveVersion: CURRENT_SAVE_VERSION, classId: "taoist", player: { level: 40 } };
  const result = migrateSave(current);
  assert.ok(result);
  assert.equal(result.migrated, false);
  assert.equal(result.fromVersion, CURRENT_SAVE_VERSION);
  assert.equal(result.saved.saveVersion, CURRENT_SAVE_VERSION);
  assert.equal(result.saved.player.migrationLevelFloor, undefined, "当前版本存档不应被写入迁移字段");
});

test("migrateSave：v3 存档升级到 v4（12 部位补齐、技能点按等级折算、罪恶值归零）", () => {
  const legacyWeapon = { id: "w1", slot: "weapon", power: 20 };
  const legacy = {
    saveVersion: 3,
    classId: "warrior",
    currentMapId: "stage_050",
    player: { level: 31, equipment: { weapon: legacyWeapon, neck: null, boots: null } },
    equipment: { weapon: legacyWeapon, neck: null, boots: null },
    inventory: [],
    mapProgress: {}
  };
  const result = migrateSave(legacy);
  assert.ok(result, "v3 存档应能迁移");
  assert.equal(result.fromVersion, 3);
  assert.equal(result.saved.saveVersion, CURRENT_SAVE_VERSION);
  const equipment = result.saved.equipment;
  assert.equal(Object.keys(equipment).length, 12, "装备应扩展为 12 部位");
  assert.equal(equipment.weapon, legacyWeapon, "既有装备不应丢失");
  for (const slotKey of ["helmet", "armor", "braceletL", "braceletR", "ringL", "ringR", "belt", "medal", "talisman"])
    assert.equal(equipment[slotKey], null, `${slotKey} 应补齐为空位`);
  assert.equal(result.saved.player.skillPoints, 30, "技能点 = (等级-1) × 1");
  assert.deepEqual(result.saved.player.skillLevels, [0, 0, 0, 0, 0, 0]);
  assert.equal(result.saved.player.sin, 0);
});

test("migrateSave：v2 旧档直接迁移到当前版本（跨多级迁移链）", () => {
  const result = migrateSave({ classId: "mage", player: { level: 16 } });
  assert.equal(result.fromVersion, 2);
  assert.equal(result.saved.player.skillPoints, 15, "跨级迁移同样获得技能点折算");
  assert.equal(Object.keys(result.saved.equipment).length, 12);
});

test("migrateSave：拒绝读取更高版本存档（禁止降级）", () => {
  assert.equal(migrateSave({ saveVersion: CURRENT_SAVE_VERSION + 1, classId: "warrior" }), null);
});

test("migrateSave：缺少迁移函数或输入非法时返回 null", () => {
  assert.equal(migrateSave({ saveVersion: 1, classId: "warrior" }), null, "v1 没有迁移函数");
  assert.equal(migrateSave(null), null);
  assert.equal(migrateSave("not-a-save"), null);
});

test("migrateSave：结果可安全序列化（迁移字段随存档落盘）", () => {
  const result = migrateSave({ classId: "warrior", player: { level: 7 } });
  const roundTrip = JSON.parse(JSON.stringify(result.saved));
  assert.equal(roundTrip.saveVersion, CURRENT_SAVE_VERSION);
  assert.equal(roundTrip.player.migrationLevelFloor, 7);
});

// ============ 0.4.4 导入存档净化（修复：导入是唯一外部存档入口的注入面） ============
import { sanitizeSavedGame } from "../../game/src/persist.js";

test("sanitizeSavedGame：物品字符串字段剥除 HTML 注入字符，颜色校验，数值强制", () => {
  const saved = {
    classId: "warrior",
    inventory: [
      {
        id: "x1",
        name: "<img src=x onerror=alert(1)>",
        desc: '含"引号"<标签>&与号',
        glyph: "矿<script>",
        color: "red",
        amount: "37.6",
        affixes: [{ key: "defense", label: "<b>防御</b>", value: "15" }]
      }
    ],
    equipment: { weapon: { id: "w1", name: "剑<svg onload=alert(2)>", color: "#a88ce3" } },
    player: { equipment: { weapon: { id: "w1", name: "剑<svg onload=alert(2)>", color: "#a88ce3" } } }
  };
  const cleaned = sanitizeSavedGame(saved);
  const item = cleaned.inventory[0];
  assert.ok(!item.name.includes("<"), "物品名中的标签必须被剥除");
  assert.ok(!item.desc.includes('"') && !item.desc.includes("<"), "描述中的引号与标签必须被剥除");
  assert.ok(!item.glyph.includes("<"), "字形中的标签必须被剥除");
  assert.equal(item.color, "#78b6ec", "非法颜色格式回退默认色");
  assert.equal(item.amount, 38, "数值字符串强制为四舍五入整数");
  assert.equal(item.affixes[0].label, "b防御/b", "标签字符被剥除后仅剩安全文本，无尖括号即无注入能力");
  assert.ok(!item.affixes[0].label.includes("<"), "词缀标签不得残留尖括号");
  assert.equal(item.affixes[0].value, 15, "词缀数值字符串强制数字");
  assert.ok(!cleaned.equipment.weapon.name.includes("<svg"), "顶层装备名剥除注入");
  assert.ok(!cleaned.player.equipment.weapon.name.includes("<svg"), "player.equipment 同步净化");
  assert.equal(cleaned.equipment.weapon.color, "#a88ce3", "合法 6 位色保留");
});

test("sanitizeSavedGame：非对象物品被剔除，装备按 12 槽位白名单重建", () => {
  const cleaned = sanitizeSavedGame({
    classId: "warrior",
    inventory: [null, "junk", 42, { id: "m1", name: "黑铁矿石", slot: "material" }],
    equipment: { weapon: null, helmet: { id: "h1", name: "头盔" }, hackSlot: { id: "evil", name: "伪造槽位" } },
    player: {}
  });
  assert.equal(cleaned.inventory.length, 1, "null / 字符串 / 数字条目全部剔除");
  assert.equal(cleaned.inventory[0].name, "黑铁矿石");
  assert.equal(cleaned.equipment.weapon, null, "空槽保持 null");
  assert.ok(cleaned.equipment.helmet.name === "头盔");
  assert.equal(cleaned.equipment.hackSlot, undefined, "非 12 槽位的键被丢弃");
  assert.equal(Object.keys(cleaned.equipment).length, 12, "装备重建后恰为 12 槽位");
});

test("sanitizeSavedGame：缺 id 物品补生成导入 id，词缀超过 4 条截断", () => {
  const cleaned = sanitizeSavedGame({
    classId: "warrior",
    inventory: [{ name: "无 id 物品", affixes: [1, 2, 3, 4, 5, 6].map((n) => ({ key: `k${n}`, label: `词${n}`, value: n })) }],
    equipment: {}
  });
  assert.ok(cleaned.inventory[0].id.startsWith("imported-"), "缺 id 时补生成导入前缀 id");
  assert.equal(cleaned.inventory[0].affixes.length, 4, "词缀最多保留 4 条");
});

test("sanitizeSavedGame：导入存档的玩家数值被钳制，超上限金币不会原样生效", () => {
  const cleaned = sanitizeSavedGame({
    classId: "warrior",
    player: {
      gold: 123456789,
      level: 999,
      exp: 99999999,
      hp: 1e9,
      maxHp: 1e9,
      marks: 99999999,
      potion: 100000,
      reforgeScroll: 100000,
      skillPoints: 100000,
      skillLevels: [99, 99, 99, 99, 99, 99, 99]
    }
  });
  assert.ok(cleaned.player.gold <= 9999999, `金币应被钳制，实际 ${cleaned.player.gold}`);
  assert.ok(cleaned.player.level <= 60, `等级应被钳制，实际 ${cleaned.player.level}`);
  assert.ok(cleaned.player.exp <= 9999999, `经验应被钳制，实际 ${cleaned.player.exp}`);
  assert.ok(cleaned.player.hp <= 999999 && cleaned.player.maxHp <= 999999, "生命应被钳制");
  assert.ok(cleaned.player.marks <= 999999, "印记应被钳制");
  assert.ok(cleaned.player.potion <= 999, "药水应被钳制");
  assert.equal(cleaned.player.skillLevels.length, 6, "技能等级数组截断到 6 个槽位");
  assert.ok(
    cleaned.player.skillLevels.every((level) => level <= 99),
    "技能等级应被钳制"
  );
});

test("sanitizeSavedGame：未提供的字段不会被凭空补成 0", () => {
  const cleaned = sanitizeSavedGame({ classId: "mage", player: { gold: 100 } });
  assert.equal(cleaned.player.gold, 100);
  assert.equal(cleaned.player.maxHp, undefined, "缺失的 maxHp 不应被写成 0/1");
  assert.equal(cleaned.player.potion, undefined, "缺失的 potion 不应被补值");
});

test("sanitizeSavedGame：旧档只存在 player.equipment 时装备不被清空", () => {
  // v2/v3 的装备可能只写在 player.equipment；净化阶段必须回退读取，否则会生成 12 槽 null 覆盖。
  const cleaned = sanitizeSavedGame({
    classId: "warrior",
    saveVersion: 2,
    player: { equipment: { weapon: { id: "w1", name: "旧档战刃", slot: "weapon", power: 12 } } }
  });
  assert.equal(cleaned.equipment.weapon?.name, "旧档战刃", "旧档嵌套装备必须保留");
  assert.equal(cleaned.player.equipment.weapon?.name, "旧档战刃", "player.equipment 同步保留");
  assert.equal(cleaned.equipment.helmet, null, "未提供槽位仍为 null");
});

test("sanitizeSavedGame：非法 slot 会被拒绝，防止拼进 img src 注入属性", () => {
  const cleaned = sanitizeSavedGame({
    classId: "warrior",
    inventory: [
      { id: "ok", name: "合法装备", slot: "weapon" },
      { id: "bad", name: "注入", slot: 'x" onerror="window.__xss=1" data-p="' }
    ]
  });
  assert.equal(cleaned.inventory.length, 1, "非法 slot 的物品应被丢弃");
  assert.equal(cleaned.inventory[0].slot, "weapon");
});

test("sanitizeSavedGame：物品数值超过上限时被钳制", () => {
  const cleaned = sanitizeSavedGame({
    classId: "warrior",
    inventory: [
      {
        id: "x",
        name: "超限装备",
        slot: "weapon",
        power: 1e308,
        value: 1e308,
        enhance: 999,
        blessing: 999,
        affixes: [{ key: "attack", label: "攻击", value: 1e308 }]
      }
    ]
  });
  const item = cleaned.inventory[0];
  assert.ok(item.power <= 100000, `power 应被钳制，实际 ${item.power}`);
  assert.ok(item.value <= 1000000, `value 应被钳制，实际 ${item.value}`);
  assert.equal(item.enhance, 15, "强化等级钳制到上限 15");
  assert.equal(item.blessing, 100, "祝福值钳制到 100");
  assert.ok(item.affixes[0].value <= 999, "词缀数值钳制到 999");
});

test("sanitizeSavedGame：历来卡层只留 1–9999 的整数层与 0–99999 的次数，脏键整表清空", () => {
  const cleaned = sanitizeSavedGame({
    classId: "warrior",
    player: { abyssFloorDeaths: { 47: 5, 88: "12.6", 0: 3, "-3": 4, x: 9, 10000: 2 } }
  });
  assert.deepEqual(cleaned.player.abyssFloorDeaths, { 47: 5, 88: 13 });
  // 不是对象（老档 / 被改成字符串）：直接删掉，别让面板去 Object.entries 字符串
  assert.equal(sanitizeSavedGame({ classId: "warrior", player: { abyssFloorDeaths: "47x5" } }).player.abyssFloorDeaths, undefined);
  assert.equal(sanitizeSavedGame({ classId: "warrior", player: {} }).player.abyssFloorDeaths, undefined);
  // 超大表只留前 400 项
  const big = {};
  for (let i = 1; i <= 600; i += 1) big[i] = 1;
  assert.equal(
    Object.keys(sanitizeSavedGame({ classId: "warrior", player: { abyssFloorDeaths: big } }).player.abyssFloorDeaths).length,
    400
  );
});

test("sanitizeSavedGame：卡层死因只留合法层号 + ≤8 个怪名 + 1–24 字 + 1–9999 次", () => {
  const cleaned = sanitizeSavedGame({
    classId: "warrior",
    player: {
      abyssFloorKillers: {
        47: { "裂碑领主·反伤": 9, 剧毒喷吐: "3.6", 空名: 0 },
        88: { 石甲守卫: 1 },
        0: { 甲: 2 },
        10000: { 乙: 2 },
        92: "不是表",
        96: { ["长".repeat(30)]: 5 }
      }
    }
  });
  // 88 层只有 1 次也保留（是否够「算死因」由面板门槛决定，净化只保证数据合法）
  assert.deepEqual(cleaned.player.abyssFloorKillers[88], { 石甲守卫: 1 });
  assert.deepEqual(cleaned.player.abyssFloorKillers[47], { "裂碑领主·反伤": 9, 剧毒喷吐: 4 });
  assert.equal(cleaned.player.abyssFloorKillers[0], undefined, "层号 0 丢弃");
  assert.equal(cleaned.player.abyssFloorKillers[10000], undefined, "越界层号丢弃（不钳到 1）");
  assert.equal(cleaned.player.abyssFloorKillers[92], undefined, "值不是对象整条丢");
  assert.equal(Object.keys(cleaned.player.abyssFloorKillers[96])[0].length, 24, "怪名截到 24 字");
  // 每层最多 8 个名字
  const many = {};
  for (let i = 0; i < 20; i += 1) many[`怪${i}`] = 1;
  const capped = sanitizeSavedGame({ classId: "warrior", player: { abyssFloorKillers: { 47: many } } });
  assert.equal(Object.keys(capped.player.abyssFloorKillers[47]).length, 8);
  // 空表 / 非对象：删掉
  assert.equal(sanitizeSavedGame({ classId: "warrior", player: { abyssFloorKillers: {} } }).player.abyssFloorKillers, undefined);
  assert.equal(sanitizeSavedGame({ classId: "warrior", player: { abyssFloorKillers: "x" } }).player.abyssFloorKillers, undefined);
});
