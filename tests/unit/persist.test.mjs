// 纯函数单元测试：存档版本迁移表（persist.js）。运行方式：npm run test:unit
// persist.js 只在函数体内访问 localStorage，因此可直接在 Node 中导入。
import test from "node:test";
import assert from "node:assert/strict";
import { CURRENT_SAVE_VERSION, migrateSave } from "../../game/src/persist.js";

// 0.11.430：净化逻辑搬到懒包 save-io.js，abyssRun 净化器由外部注入（与 importSave 同一槽位）。
setAbyssRunSanitizer(sanitizeAbyssRun);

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
import { sanitizeSavedGame, setAbyssRunSanitizer } from "../../game/src/save-io.js";
import { sanitizeAbyssRun } from "../../game/src/persist.js";

test("setAbyssRunSanitizer：注入非函数时保留兜底实现（不把槽位写成非函数）", () => {
  // 导入存档是玩家自选文件触发的路径，槽位被写坏会在 FileReader 回调里直接 TypeError；
  // 所以非函数一律拒绝并保留原实现。
  assert.equal(setAbyssRunSanitizer(undefined), false);
  assert.equal(setAbyssRunSanitizer(null), false);
  assert.equal(setAbyssRunSanitizer("not-a-fn"), false);
  assert.equal(setAbyssRunSanitizer(sanitizeAbyssRun), true);
  const cleaned = sanitizeSavedGame({ classId: "warrior", inventory: [], player: { gold: 10 }, abyssRun: { floor: 3 } });
  assert.ok(cleaned, "注入之后的净化仍要能跑通");
});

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

test("sanitizeSavedGame：卡层记录只留合法 [层号, 怪名]，越界整条丢、最多 400 条", () => {
  const cleaned = sanitizeSavedGame({
    classId: "warrior",
    player: {
      abyssDeathLog: [
        [47, "裂碑领主·反伤"],
        [47, "  剧毒喷吐  "],
        [88, "石甲守卫"],
        [0, "甲"], // 层号 0 丢弃（不钳到 1，那会把脏键伪装成合法卡层）
        [10000, "乙"], // 越界层号丢弃
        [92, ""], // 空怪名丢弃
        [96, "长".repeat(30)], // 怪名截 24 字
        "不是数组行", // 非 [层号, 怪名] 整条丢
        [93] // 长度不足也丢
      ]
    }
  });
  assert.deepEqual(cleaned.player.abyssDeathLog, [
    [47, "裂碑领主·反伤"],
    [47, "剧毒喷吐"],
    [88, "石甲守卫"],
    [96, "长".repeat(24)]
  ]);
  // 最多 400 条（保留最新的 400 条）
  const big = Array.from({ length: 600 }, (_, i) => [(i % 300) + 1, "怪"]);
  const capped = sanitizeSavedGame({ classId: "warrior", player: { abyssDeathLog: big } });
  assert.equal(capped.player.abyssDeathLog.length, 400);
  assert.deepEqual(capped.player.abyssDeathLog[399], [(599 % 300) + 1, "怪"], "截尾要保留最新的记录");
  // 空数组 / 非数组 / 缺失：删掉，不留空壳
  assert.equal(sanitizeSavedGame({ classId: "warrior", player: { abyssDeathLog: [] } }).player.abyssDeathLog, undefined);
  assert.equal(sanitizeSavedGame({ classId: "warrior", player: { abyssDeathLog: "47x5" } }).player.abyssDeathLog, undefined);
  assert.equal(sanitizeSavedGame({ classId: "warrior", player: {} }).player.abyssDeathLog, undefined);
});
