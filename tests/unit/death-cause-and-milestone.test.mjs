// 0.11.275：死因归并（death-cause.js）与深层里程碑文案（abyss-pace.js announceAbyssMilestone）。
// 为什么单独钉：
//   ① 死因归并现在是**唯一实现**，章末字幕 / 设置面板战绩 / 深层里程碑行三处共用，
//      口径一旦漂移（谁多算一条、谁没 trim），三个界面就会互相打脸；
//   ② 里程碑文案从主包搬到懒包，`spanText`/`paceText` 也一起搬走了，格式化口径必须守住。
import test from "node:test";
import assert from "node:assert/strict";
import { causeTip, topDeathCause, topStuckStages } from "../../game/src/death-cause.js";
import { announceAbyssMilestone, notifyPaceRecord } from "../../game/src/abyss-pace.js";
import { runSummary } from "../../game/src/abyss-apex-panel.js";

test("topDeathCause：取出现次数最多的一条；并列时取先出现的（Map 插入序）", () => {
  assert.deepEqual(topDeathCause([{ killer: "中毒" }, { killer: "裂碑领主" }, { killer: "中毒" }]), { label: "中毒", count: 2 });
  assert.deepEqual(topDeathCause([{ killer: "A" }, { killer: "B" }]), { label: "A", count: 1 });
});

test("topDeathCause：空值 / 脏数据不参与计数，全脏时返回 null", () => {
  assert.equal(topDeathCause([]), null);
  assert.equal(topDeathCause(null), null);
  assert.equal(topDeathCause(undefined), null);
  assert.equal(topDeathCause([{ killer: "" }, { killer: "   " }, {}, null]), null);
  assert.deepEqual(topDeathCause([{ killer: " 中毒 " }, { killer: "中毒" }]), { label: "中毒", count: 2 });
});

test("announceAbyssMilestone：日志写清层数、层均与最深纪录；toast 只报层均", () => {
  const logs = [];
  const toasts = [];
  announceAbyssMilestone({
    player: { abyssSec: 1800, abyssFloors: 5, abyssT0: 0 },
    floor: 40,
    ps: 3000,
    best: 41,
    log: (text, kind) => logs.push({ text, kind }),
    toast: (text) => toasts.push(text)
  });
  assert.equal(logs.length, 1);
  assert.equal(logs[0].kind, "loot");
  assert.match(logs[0].text, /深层里程碑<\/b>：第 40 层首通/);
  assert.match(logs[0].text, /层均 6\.0 分/);
  assert.match(logs[0].text, /本轮 50 分/);
  assert.match(logs[0].text, /最深纪录 41 层/);
  assert.equal(toasts.length, 1);
  assert.match(toasts[0], /^深层里程碑：第 40 层首通 · 层均 6\.0 分$/);
});

test("worstAbyssFloor / announceAbyssMilestone：里程碑行报出最卡的一层（同层死 ≥2 次）", async () => {
  const { worstAbyssFloor, WORST_FLOOR_MIN_DEATHS } = await import("../../game/src/abyss-pace.js");
  assert.equal(WORST_FLOOR_MIN_DEATHS, 2);
  const rows = (...ids) => ids.map((mapId) => ({ mapId, killer: "毒蛛" }));

  // 只死 1 次的层不算卡：运气也长这样
  assert.equal(worstAbyssFloor(rows("abyss-F41")), null);
  // 非深层地图（主线 c01-01 / 缺 mapId）不参与
  assert.equal(worstAbyssFloor(rows("c01-01", "c01-01", "c01-01", undefined)), null);
  // 同层 3 次最多 → 就是它
  assert.deepEqual(worstAbyssFloor(rows("abyss-F41", "abyss-F42", "abyss-F42", "abyss-F42", "abyss-F43")), {
    floor: 42,
    count: 3
  });
  // 并列取更浅那一层（越浅越该先解决）
  assert.deepEqual(worstAbyssFloor(rows("abyss-F52", "abyss-F51", "abyss-F52", "abyss-F51")), { floor: 51, count: 2 });
  // 脏数据不抛
  assert.equal(worstAbyssFloor(null), null);
  assert.equal(worstAbyssFloor([null, {}, { mapId: "abyss-Fx" }]), null);

  // 日志行：有卡层才追加，toast 保持不塞（里程碑 toast 已经在报层均）
  const logs = [];
  const toasts = [];
  announceAbyssMilestone({
    player: { abyssSec: 1800, abyssFloors: 5, abyssT0: 0 },
    floor: 50,
    ps: 2000,
    best: 50,
    deaths: rows("abyss-F47", "abyss-F47", "abyss-F47", "abyss-F48"),
    log: (text) => logs.push(text),
    toast: (text) => toasts.push(text)
  });
  assert.match(logs[0], /最卡 F47（死 3 次）/);
  assert.match(logs[0], /最深纪录 50 层/, "卡层插在中间，最深纪录仍要在");
  assert.equal(toasts.length, 1);
  assert.ok(!toasts[0].includes("最卡"), `toast 不该塞卡层：${toasts[0]}`);

  // 没到门槛 / 没传 deaths：退回原样，不多一个字
  const quiet = [];
  announceAbyssMilestone({
    player: { abyssSec: 1800, abyssFloors: 5, abyssT0: 0 },
    floor: 50,
    ps: 2000,
    best: 50,
    deaths: rows("abyss-F47"),
    log: (text) => quiet.push(text)
  });
  assert.ok(!quiet[0].includes("最卡"), `死 1 次不该报卡层：${quiet[0]}`);
  const bare = [];
  announceAbyssMilestone({
    player: { abyssSec: 1800, abyssFloors: 5, abyssT0: 0 },
    floor: 50,
    ps: 2000,
    best: 50,
    log: (text) => bare.push(text)
  });
  assert.ok(!bare[0].includes("最卡"), `没有死亡上下文时不该报卡层：${bare[0]}`);
});

test("topStuckFloors：历来卡层取次数最多的前几层，门槛 3 次、脏项不参与", async () => {
  const { topStuckFloors, STUCK_FLOOR_MIN } = await import("../../game/src/abyss-pace.js");
  assert.equal(STUCK_FLOOR_MIN, 3);
  // 0.11.296：入参是 `player.abyssDeathLog` 的扁平数组 [层号, 怪名]
  const log = (spec) => Object.entries(spec).flatMap(([floor, count]) => Array.from({ length: count }, () => [Number(floor), "怪"]));

  assert.deepEqual(topStuckFloors(log({ 47: 5, 88: 3, 120: 2 })), [
    { floor: 47, count: 5 },
    { floor: 88, count: 3 }
  ]);
  // 同次数取更浅：F88 / F92 都 4 次 → 先报 88
  assert.deepEqual(topStuckFloors(log({ 92: 4, 88: 4 })), [
    { floor: 88, count: 4 },
    { floor: 92, count: 4 }
  ]);
  // limit 生效
  assert.deepEqual(topStuckFloors(log({ 1: 9, 2: 8, 3: 7, 4: 6 }), { limit: 2 }), [
    { floor: 1, count: 9 },
    { floor: 2, count: 8 }
  ]);
  // 脏数据 / 空表 / 老档没有这个键：返回空数组，不抛
  assert.deepEqual(topStuckFloors([["x", "怪"], ["-3", "怪"], [0, "怪"], [null, "怪"], "脏行", [47]]), []);
  assert.deepEqual(topStuckFloors(undefined), []);
  assert.deepEqual(topStuckFloors(null), []);
  assert.deepEqual(topStuckFloors({ 47: 5 }), [], "旧对象结构不再被当数组遍历");
  // min 可覆盖：面板要给「死 2 次」也能报时（当前不用，但接口别写死）
  assert.deepEqual(topStuckFloors(log({ 47: 2 }), { min: 2 }), [{ floor: 47, count: 2 }]);
});

test("topStuckKiller：某层头号死因取次数最多者，门槛 2 次、脏数据不参与", async () => {
  const { topStuckKiller, STUCK_KILLER_MIN } = await import("../../game/src/abyss-pace.js");
  assert.equal(STUCK_KILLER_MIN, 2);

  const log = [
    [47, "裂碑领主·反伤"],
    [47, "裂碑领主·反伤"],
    [47, "裂碑领主·反伤"],
    [47, "剧毒喷吐"],
    [47, "剧毒喷吐"],
    [88, "石甲守卫"]
  ];
  assert.deepEqual(topStuckKiller(log, 47), { name: "裂碑领主·反伤", count: 3 }, "并列 3:2 取次数多者");
  // 并列 3:3 时取先出现的（不制造随机波动）
  assert.deepEqual(topStuckKiller([...log, [47, "剧毒喷吐"]], 47), { name: "裂碑领主·反伤", count: 3 });
  // 门槛：只死 1 次的怪不配叫死因
  assert.equal(topStuckKiller(log, 88), null);
  // 没有该层 / 空表 / 老档没这键：返回 null，不抛
  assert.equal(topStuckKiller(log, 120), null);
  assert.equal(topStuckKiller(undefined, 47), null);
  assert.equal(topStuckKiller([["47", "怪"]], 0), null, "层号 0 不参与");
  // 脏值忽略；min 可覆盖
  assert.deepEqual(
    topStuckKiller(
      [
        [47, "未知"],
        [47, "毒"],
        [47, "毒"]
      ],
      47
    ),
    { name: "毒", count: 2 }
  );
  assert.deepEqual(topStuckKiller([[47, "甲"]], 47, { min: 1 }), { name: "甲", count: 1 });
});

test("announceAbyssMilestone：层均不足 90 秒报秒；floor 为 0 时整条不触发", () => {
  const logs = [];
  announceAbyssMilestone({
    player: { abyssSec: 200, abyssFloors: 4, abyssT0: 0 },
    floor: 10,
    ps: 200,
    best: 0,
    log: (text) => logs.push(text)
  });
  assert.match(logs[0], /层均 50 秒/);
  assert.match(logs[0], /最深纪录 10 层/, "best 为 0 时应回落到当前层");
  const silent = [];
  announceAbyssMilestone({ player: {}, floor: 0, ps: 0, best: 0, log: (t) => silent.push(t) });
  assert.equal(silent.length, 0);
});

test("notifyPaceRecord：只在有 prev 时写日志，缺回调不报错", () => {
  const logs = [];
  notifyPaceRecord({ avg: 160, prev: 200, floors: 5 }, (text, kind) => logs.push({ text, kind }));
  assert.equal(logs.length, 1);
  assert.equal(logs[0].kind, "warn");
  assert.match(logs[0].text, /层均新纪录<\/b>：层均 2\.7 分（本趟 5 层，上次 层均 3\.3 分）/);
  assert.doesNotThrow(() => notifyPaceRecord(null, () => {}));
  assert.doesNotThrow(() => notifyPaceRecord({ avg: 160, prev: 200, floors: 5 }, null));
});

test("runSummary：F330 收官小结按「层数 · 层均 · 深层死亡 · 主要死因」拼", () => {
  const state = {
    player: { abyssFloors: 12, abyssSec: 3600, deaths: 7, abyssDeathsAt: 3 },
    diagnostics: { deaths: [{ killer: "中毒" }, { killer: "中毒" }, { killer: "反伤" }, { killer: "中毒" }] }
  };
  const text = runSummary(state);
  assert.equal(text, "本趟清层 12 层 · 层均 5.0 分 · 深层死亡 4 次 · 主要死因 中毒 ×3");
});

test("runSummary：没进过深层（0 层）返回空；<3 层不报层均；只死 1 次不报死因", () => {
  assert.equal(runSummary({ player: { abyssFloors: 0 } }), "");
  assert.equal(runSummary(null), "");
  assert.equal(runSummary({ player: { abyssFloors: 2, abyssSec: 100, deaths: 0 } }), "本趟清层 2 层");
  assert.equal(
    runSummary({ player: { abyssFloors: 5, abyssSec: 150, deaths: 1, abyssDeathsAt: 0 }, diagnostics: { deaths: [{ killer: "中毒" }] } }),
    "本趟清层 5 层 · 层均 30 秒 · 深层死亡 1 次"
  );
  // 脏数据：killer 全空 → 只报死亡数，不报死因
  assert.equal(
    runSummary({
      player: { abyssFloors: 5, abyssSec: 900, deaths: 3, abyssDeathsAt: 0 },
      diagnostics: { deaths: [{}, { killer: "" }, null] }
    }),
    "本趟清层 5 层 · 层均 3.0 分 · 深层死亡 3 次"
  );
});

test("causeTip：按死因给可执行建议，复合标签先命中反伤", () => {
  assert.match(causeTip("中毒"), /解毒药/);
  assert.match(causeTip("裂碑领主·反伤"), /反伤期间停手/, "复合标签必须先识别反伤");
  assert.match(causeTip("地面危险区"), /红圈/);
  assert.equal(causeTip(""), "");
  assert.equal(causeTip(null), "");
  // 认不出的怪名走通用建议，不能返回空（否则面板会少一行而看不出原因）
  const fallback = causeTip("某个没见过的首领");
  assert.ok(fallback.length > 4, `未识别死因也要给通用建议：${fallback}`);
  assert.ok(!/解毒药|红圈|反伤/.test(fallback), `通用建议不该套用具体解法：${fallback}`);
});

test("shortCauseTip：复活提示只给能照做的极短短语，认不出就不加", async () => {
  const { shortCauseTip } = await import("../../game/src/death-cause.js");
  assert.equal(shortCauseTip("沙蝎王"), "", "认不出的怪名不该硬编建议");
  assert.equal(shortCauseTip(""), "");
  assert.equal(shortCauseTip(null), "");
  assert.equal(shortCauseTip("中毒"), "备解毒药");
  assert.equal(shortCauseTip("裂碑领主·反伤"), "反伤先停手", "复合标签先命中反伤");
  assert.equal(shortCauseTip("地面危险区"), "别站红圈");
  assert.equal(shortCauseTip("沙蝎王（锁定）"), "拐弯拉开");
  assert.equal(shortCauseTip("回响"), "抢半套就走");
  // 极短是硬约束：复活 toast 一行放得下，超过 8 字就失去「一眼照做」的意义
  for (const label of ["中毒", "裂碑领主·反伤", "地面危险区", "回响"]) {
    assert.ok(shortCauseTip(label).length <= 8, `${label} 的短语过长`);
  }
});

test("repeatCause / reviveTip：只认尾部连续同因，3 次才开口", async () => {
  const { repeatCause, reviveTip, REPEAT_CAUSE_MIN } = await import("../../game/src/death-cause.js");
  assert.equal(REPEAT_CAUSE_MIN, 3);
  const rows = (...names) => names.map((killer) => ({ killer }));

  // 单次 / 空数据：不说话
  assert.equal(repeatCause(rows("中毒")), null);
  assert.equal(repeatCause([]), null);
  assert.equal(repeatCause(null), null);
  // 中间换过死因就重新计数（尾部只有 2 次）
  assert.deepEqual(repeatCause(rows("中毒", "中毒", "沙蝎王", "中毒", "中毒")), { label: "中毒", count: 2 });
  // 尾部连续 3 次
  assert.deepEqual(repeatCause(rows("沙蝎王", "中毒", "中毒", "中毒")), { label: "中毒", count: 3 });

  // 复活提示后缀：先解法、后连死；不足 3 次只有解法
  assert.equal(reviveTip(rows("沙蝎王", "中毒")), "备解毒药");
  assert.equal(reviveTip(rows("沙蝎王", "中毒", "中毒", "中毒")), "备解毒药 · 连死 3 次");
  // 认不出的怪名：只有连死提示，不许硬编解法
  assert.equal(reviveTip(rows("沙蝎王", "沙蝎王", "沙蝎王")), "连死 3 次");
  assert.equal(reviveTip(rows("沙蝎王", "沙蝎王")), "");
  assert.equal(reviveTip([]), "");
  // 太长会挤爆一行 toast：后缀整体控制在 16 字以内
  assert.ok(reviveTip(rows("中毒", "中毒", "中毒", "中毒", "中毒")).length <= 16);
});

test("repeatCause：连死必须同一张图，换图不合并（老存档无 mapId 退回旧口径）", async () => {
  const { repeatCause, reviveTip } = await import("../../game/src/death-cause.js");
  const at = (mapId, killer) => ({ mapId, killer });

  // A 图死 2 次 + B 图死 1 次：不是「连死 3 次」。尾部只有 B 图的 1 次 → 不说话。
  assert.equal(repeatCause([at("c01-01", "中毒"), at("c01-01", "中毒"), at("c01-02", "中毒")]), null, "跨图不能拼成连死");
  // B 图自己连死 3 次 → 正常报
  assert.deepEqual(repeatCause([at("c01-01", "中毒"), at("c01-02", "中毒"), at("c01-02", "中毒"), at("c01-02", "中毒")]), {
    label: "中毒",
    count: 3
  });
  // 同一张图里换了死因，也不是连死
  assert.equal(repeatCause([at("c01-02", "中毒"), at("c01-02", "沙蝎王"), at("c01-02", "中毒")]), null);
  // 老存档：没有 mapId 字段 → 退回旧口径（跨图也算），不能因为缺字段就永远不提示
  assert.deepEqual(repeatCause([{ killer: "中毒" }, { killer: "中毒" }, { killer: "中毒" }]), {
    label: "中毒",
    count: 3
  });
  // 复活提示同步受影响：跨图不追加「连死」
  assert.equal(reviveTip([at("c01-01", "中毒"), at("c01-01", "中毒"), at("c01-02", "中毒")]), "备解毒药");
});

test("mapDeathStreak / reviveTip：同图连死不同原因也要开口（同因优先）", async () => {
  const { mapDeathStreak, reviveTip } = await import("../../game/src/death-cause.js");
  const at = (mapId, killer) => ({ mapId, killer });

  // 同图连着倒下 3 次，但死因各不相同 → 本图连死提示
  assert.equal(mapDeathStreak([at("c01-01", "中毒"), at("c01-01", "沙蝎王"), at("c01-01", "地面危险区")]), 3);
  assert.equal(reviveTip([at("c01-01", "中毒"), at("c01-01", "沙蝎王"), at("c01-01", "地面危险区")]), "别站红圈 · 本图连死 3 次");
  // 不足 3 次不说话
  assert.equal(mapDeathStreak([at("c01-01", "中毒"), at("c01-01", "沙蝎王")]), 0);
  // 换图就断
  assert.equal(mapDeathStreak([at("c01-01", "中毒"), at("c01-02", "沙蝎王"), at("c01-02", "中毒")]), 0);
  // 老存档无 mapId：数不出来就返回 0（不臆测）
  assert.equal(mapDeathStreak([{ killer: "中毒" }, { killer: "中毒" }, { killer: "中毒" }]), 0);
  // 同因连死更具体 → 优先，不再叠加「本图连死」
  const same = [at("c01-01", "中毒"), at("c01-01", "中毒"), at("c01-01", "中毒")];
  assert.equal(reviveTip(same), "备解毒药 · 连死 3 次");
  // 同因 + 本图混在一起：同因 3 次仍优先
  assert.equal(
    reviveTip([at("c01-01", "沙蝎王"), at("c01-01", "中毒"), at("c01-01", "中毒"), at("c01-01", "中毒")]),
    "备解毒药 · 连死 3 次"
  );
  // 后缀整体仍是「一行放得下」的量级
  assert.ok(reviveTip([at("c01-01", "中毒"), at("c01-01", "沙蝎王"), at("c01-01", "地面危险区")]).length <= 20);
});

test("reviveTip：同图倒下 5 次以上要给「出口」而不是再报一个数字", async () => {
  const { reviveTip, mapDeathStreak, STUCK_STREAK_MIN } = await import("../../game/src/death-cause.js");
  const at = (mapId, killer) => ({ mapId, killer });
  assert.equal(STUCK_STREAK_MIN, 5);

  // 4 次：只报次数，不催回城
  const four = [at("c01-01", "中毒"), at("c01-01", "沙蝎王"), at("c01-01", "地面危险区"), at("c01-01", "毒蛛")];
  assert.equal(mapDeathStreak(four), 4);
  assert.match(reviveTip(four), /本图连死 4 次/);
  assert.ok(!reviveTip(four).includes("按 F 买药"), "4 次还不该催回城");

  // 5 次：追加「按 F 买药」（0.11.286：出口指向买药，不是已自动完成的「补给」）
  // 0.11.291：出口要判定买得起——药水 90 金，这里给 200 金
  const five = [...four, at("c01-01", "中毒")];
  assert.match(reviveTip(five, { gold: 200 }), /本图连死 5 次 · 按 F 买药/, `5 次应给出口：${reviveTip(five, { gold: 200 })}`);
  // 同因连死仍然优先（那一句更具体），不叠加回城建议
  const sameCauseFive = [at("c01-01", "中毒"), at("c01-01", "中毒"), at("c01-01", "中毒"), at("c01-01", "中毒"), at("c01-01", "中毒")];
  assert.equal(reviveTip(sameCauseFive), "备解毒药 · 连死 5 次");
  // 后缀长度仍是一行量级（移动端 360px 要放得下）
  assert.ok(reviveTip(five, { gold: 200 }).length <= 26, `后缀过长：${reviveTip(five, { gold: 200 })}`);
});

test("canEnhanceAny / reviveTip：8 次深坑才提「强化装备」，且必须真能强化才说", async () => {
  const { reviveTip, canEnhanceAny, STUCK_HARD_STREAK_MIN } = await import("../../game/src/death-cause.js");
  const at = (mapId, killer) => ({ mapId, killer });
  assert.equal(STUCK_HARD_STREAK_MIN, 8);

  // 强化 +0 → +1 需要 70 * 1.5 = 105 金币；+8 起还要 1 件材料
  const player = (patch = {}) => ({
    gold: 200,
    equipment: { weapon: { slot: "weapon", name: "铁剑", enhance: 0, power: 10 } },
    ...patch
  });
  const deep = (n) => Array.from({ length: n }, (_, i) => at("abyss-F12", ["中毒", "沙蝎王", "毒蛛"][i % 3]));

  // —— 能否强化 ——
  assert.equal(canEnhanceAny(player(), []), true, "200 金 + 白板武器应可强化 +1");
  assert.equal(canEnhanceAny(player({ gold: 50 }), []), false, "金币不够就不算能强化");
  assert.equal(canEnhanceAny(player({ equipment: {} }), []), false, "没穿装备不能说他能强化");
  assert.equal(
    canEnhanceAny(player({ equipment: { weapon: { slot: "weapon", enhance: 15, power: 10 } } }), []),
    false,
    "+15 已满级，不能再强化"
  );
  assert.equal(
    canEnhanceAny(player({ equipment: { weapon: { slot: "weapon", enhance: 8, power: 10 } } }), []),
    false,
    "+8 之后缺黑铁矿石也不能强化"
  );
  assert.equal(
    // +8 → +9 要 70 * 1.5^9 ≈ 2691 金，所以这一条金币得给够
    canEnhanceAny(player({ gold: 3000, equipment: { weapon: { slot: "weapon", enhance: 8, power: 10 } } }), [
      { slot: "material", name: "黑铁矿石" }
    ]),
    true,
    "带材料时 +8 可继续强化"
  );

  // —— 提示阶梯 ——
  // 5–7 次：仍只有「按 F 买药」，哪怕能强化也不提前说（避免一步到位的噪音）
  const seven = reviveTip(deep(7), player(), []);
  assert.match(seven, /本图连死 7 次 · 按 F 买药$/);
  assert.ok(!seven.includes("强化装备"), `7 次不该提强化：${seven}`);
  // 8 次 + 能强化：追加「强化装备」
  const eight = reviveTip(deep(8), player(), []);
  assert.match(eight, /本图连死 8 次 · 按 F 买药 · 强化装备（武器）$/, `深坑要指明部位：${eight}`);
  // 8 次但强化不起：不许给做不到的建议。
  // 0.11.291：10 金连药水（90）都买不起，出口也不能指向商店 → 「打怪攒药钱」
  const poor = reviveTip(deep(8), player({ gold: 10 }), []);
  assert.match(poor, /本图连死 8 次 · 打怪攒药钱$/, `买不起药就不该指商店：${poor}`);
  assert.ok(!poor.includes("强化装备"), `买不起就不该提强化：${poor}`);
  assert.ok(!poor.includes("按 F 买药"), `买不起药却让玩家按 F：${poor}`);
  // 69 金：够买材料（60）但不够药水（90）——出口仍应是攒钱
  assert.match(reviveTip(deep(8), player({ gold: 69 }), []), /打怪攒药钱$/);
  // 没传 player（旧调用方）：按「没钱」处理，不抛
  assert.match(reviveTip(deep(8)), /本图连死 8 次 · 打怪攒药钱$/);
  // 同因连死 5–7 次：只报同因，不叠加出口（0.11.284 起的口径）
  const sameSix = reviveTip(
    Array.from({ length: 6 }, () => at("abyss-F12", "中毒")),
    player(),
    []
  );
  assert.equal(sameSix, "备解毒药 · 连死 6 次");
  // 同因连死到 8 次＝同图深坑：同因那句仍最具体，但出口与强化必须跟上（0.11.287）
  const same = reviveTip(
    Array.from({ length: 8 }, () => at("abyss-F12", "中毒")),
    player(),
    []
  );
  assert.equal(same, "备解毒药 · 连死 8 次 · 按 F 买药 · 强化装备（武器）");
  // 认不出的怪名同因 8 次：没有解法短语，别的照给
  const sameUnknown = reviveTip(
    Array.from({ length: 8 }, () => at("abyss-F12", "毒蛛")),
    player(),
    []
  );
  assert.equal(sameUnknown, "连死 8 次 · 按 F 买药 · 强化装备（武器）");
  // 最长文案仍是一行量级（640×360 下 ~384px，toast-fit 用例兜底几何）
  assert.ok(same.length <= 34, `后缀过长：${same}`);
});

test("reviveExitText：买得起才指商店，买不起指「打怪攒药钱」，两句等宽", async () => {
  const { reviveExitText, canAffordPotion, REVIVE_POTION_PRICE } = await import("../../game/src/death-cause.js");
  const { SHOP_GOODS } = await import("../../game/src/shop.js");
  // 价格必须与杂货商同源：两边各写一个 90 迟早漂移，单价一改这条会先红
  const potion = SHOP_GOODS.find((good) => good.id === "potion");
  assert.equal(REVIVE_POTION_PRICE, potion.price, "复活提示的药水价必须与 SHOP_GOODS 一致");

  assert.equal(reviveExitText({ gold: REVIVE_POTION_PRICE }), "按 F 买药");
  assert.equal(reviveExitText({ gold: 1200 }), "按 F 买药");
  assert.equal(reviveExitText({ gold: REVIVE_POTION_PRICE - 1 }), "打怪攒药钱");
  assert.equal(reviveExitText({ gold: 0 }), "打怪攒药钱");
  assert.equal(reviveExitText(undefined), "打怪攒药钱", "老调用方没传 player 时不能抛");
  assert.equal(reviveExitText({}), "打怪攒药钱", "gold 缺失按 0 处理");
  assert.equal(canAffordPotion({ gold: 89.9 }), false, "小数金币向下取整，不够就是不够");
  // 换句不会撑爆预算：0.11.288 的 38 字上限是按「按 F 买药」（6 字，含空格）量的，
  // 「打怪攒药钱」只有 5 字，反而省 1 字——所以这里只要求不更宽。
  assert.ok([...reviveExitText({ gold: 0 })].length <= [...reviveExitText({ gold: 999 })].length);
});

test("reviveSegments / fitReviveSegments：片段表按优先级丢，先丢次数、动作永远留住", async () => {
  const { reviveSegments, fitReviveSegments, reviveTip, REVIVE_TIP_MAX } = await import("../../game/src/death-cause.js");
  const at = (mapId, killer) => ({ mapId, killer });
  assert.equal(REVIVE_TIP_MAX, 38);

  // 深坑：片段必须按「解法 → 次数 → 出口 → 变强」的显示顺序给出
  const deep = [at("abyss-F12", "中毒"), at("abyss-F12", "沙蝎王"), at("abyss-F12", "毒蛛")];
  const eight = [...deep, ...deep, at("abyss-F12", "中毒"), at("abyss-F12", "沙蝎王")];
  const player = { gold: 200, equipment: { weapon: { slot: "weapon", name: "铁剑", enhance: 0, power: 10 } } };
  assert.deepEqual(
    reviveSegments(eight, player, []).map((seg) => seg.text),
    ["本图连死 8 次", "按 F 买药", "强化装备（武器）"]
  );
  // 保留优先级必须「动作 > 次数」：否则一超长就先丢动作，等于回到 0.11.285 的老毛病
  const keeps = Object.fromEntries(reviveSegments(eight, player, []).map((seg) => [seg.text, seg.keep]));
  assert.ok(keeps["按 F 买药"] > keeps["本图连死 8 次"], "出口必须比次数更值得留");
  assert.ok(keeps["强化装备（武器）"] > keeps["本图连死 8 次"], "变强建议也必须比次数更值得留");
  // 同优先级（两片都是次数）时丢靠后的那片
  assert.equal(
    fitReviveSegments(
      [
        { text: "甲", keep: 2 },
        { text: "乙", keep: 2 }
      ],
      1
    ),
    "甲",
    "同优先级要丢靠后的"
  );
  // 预算是整段字数，` · ` 分隔符也算：5+3+9=17 装不进 16
  assert.equal(
    fitReviveSegments(
      [
        { text: "反伤先停手", keep: 6 },
        { text: "本图连死 9 次", keep: 2 }
      ],
      16
    ),
    "反伤先停手 · 本图连死 9 次"
  );
  assert.equal(
    fitReviveSegments(
      [
        { text: "反伤先停手", keep: 6 },
        { text: "本图连死 9 次", keep: 2 }
      ],
      15
    ),
    "反伤先停手"
  );
  // 极端预算：0 字什么都不说，空片段也不臆造
  assert.equal(fitReviveSegments([{ text: "甲", keep: 6 }], 0), "");
  assert.equal(fitReviveSegments([], 38), "");

  // 真实场景：怪名很长时前缀吃掉大半预算 → 次数被丢，出口还在
  const longRow = (n) => Array.from({ length: n }, (_, i) => at("c01-01", ["裂碑领主·反伤", "中毒", "毒蛛"][i % 3]));
  const nine = [...longRow(8), at("c01-01", "裂碑领主·反伤")];
  // 前缀 `已复活：裂碑领主·反伤 · 毒 2 层 · ` 共 23 字 → 后缀只剩 15
  assert.equal(reviveTip(nine, player, [], 15), "反伤先停手 · 按 F 买药", "预算紧时要丢次数、留出口");
  // 预算再紧到 8 字：只能留优先级最高的解法
  assert.equal(reviveTip(nine, player, [], 8), "反伤先停手");
  // 预算充裕时三片齐全
  // 38 字刚好装下四片（5+3+9+3+7+3+8 = 38）：说明「部位」没把预算撑爆
  assert.equal(reviveTip(nine, player, [], 38), "反伤先停手 · 本图连死 9 次 · 按 F 买药 · 强化装备（武器）");
});

test("reviveTip：首领残血只在「没连死 + 真的快打死」时才报", async () => {
  const { reviveTip } = await import("../../game/src/death-cause.js");
  const at = (mapId, killer, bossHpPct) => ({ mapId, killer, bossHpPct });

  // 单次倒在首领手里、只剩 12%：告诉玩家「就差一点」，值得再进
  assert.equal(reviveTip([at("c01-10", "玄烬帝尊", 12)]), "首领剩 12%");
  // 还剩 90%：不说。报出来只是提醒他打得很差，没有动作可做
  assert.equal(reviveTip([at("c01-10", "玄烬帝尊", 90)]), "");
  // 首领残血 + 死因能认出来：解法在前、残血在后
  assert.equal(reviveTip([at("c01-10", "裂碑领主·反伤", 30)]), "反伤先停手 · 首领剩 30%");
  // 已经连死了：玩家要的是出口，不是「你差点赢」——即使只剩 12% 也不报
  assert.equal(reviveTip([at("c01-10", "玄烬帝尊", 12), at("c01-10", "玄烬帝尊", 12), at("c01-10", "玄烬帝尊", 12)]), "连死 3 次");
  // 没有这个字段（老存档 / 非首领致死）→ 不报，不写成 NaN
  assert.equal(reviveTip([at("c01-10", "沙蝎王")]), "");
  assert.equal(reviveTip([at("c01-10", "沙蝎王", null)]), "");
});

test("firstEnhanceable：带回「哪个部位」，且与 canEnhanceAny 同源", async () => {
  const { firstEnhanceable, canEnhanceAny, reviveTip } = await import("../../game/src/death-cause.js");
  const sword = { slot: "weapon", name: "铁剑", enhance: 0, power: 10 };
  const helmet = { slot: "helmet", name: "铁盔", enhance: 15, power: 5 };
  // 武器可强化、头盔已满级 → 只点名武器
  assert.deepEqual(
    (({ slot, item }) => ({ slot, item: item.name }))(firstEnhanceable({ gold: 200, equipment: { weapon: sword, helmet } }, [])),
    { slot: "weapon", item: "铁剑" }
  );
  // 一路扫到第二件：武器没穿时轮到头盔（+0 可强化）
  assert.equal(firstEnhanceable({ gold: 200, equipment: { weapon: null, helmet: { ...helmet, enhance: 0 } } }, []).slot, "helmet");
  // 一件都不行 / 脏数据：null，且 canEnhanceAny 同步为 false
  for (const player of [null, {}, { gold: 0, equipment: { weapon: sword } }, { gold: 99999, equipment: { weapon: helmet } }]) {
    assert.equal(firstEnhanceable(player, []), null, `不该认为可强化：${JSON.stringify(player)}`);
    assert.equal(canEnhanceAny(player, []), false);
  }
  // 部位标签进文案：头盔档（不是武器）
  const at = (killer) => ({ mapId: "abyss-F9", killer });
  const deep = Array.from({ length: 8 }, (_, i) => at(["中毒", "沙蝎王", "毒蛛"][i % 3]));
  assert.match(
    reviveTip(deep, { gold: 200, equipment: { helmet: { slot: "helmet", name: "铁盔", enhance: 0 } } }, []),
    /按 F 买药 · 强化装备（头盔）$/
  );
});

test("potionShortfall：买不起时按本图单只金币报「还差几只」，只数有界", async () => {
  const { potionShortfall, reviveExitText, REVIVE_POTION_PRICE } = await import("../../game/src/death-cause.js");
  const map = (golds) => ({ monsterTypes: golds.map((gold) => ({ gold })) });

  // 出口本身维持 0.11.291 的两档（不受只数影响）
  assert.equal(reviveExitText({ gold: 0 }), "打怪攒药钱");
  assert.equal(reviveExitText({ gold: REVIVE_POTION_PRICE }), "按 F 买药");
  // 有钱 / 拿不到口径 / 脏值：不报只数（不能出现「还差 0 只」或除零）
  assert.equal(potionShortfall({ gold: 500 }, 45), "");
  assert.equal(potionShortfall({ gold: 0 }, 0), "");
  assert.equal(potionShortfall({ gold: 0 }, -5), "");
  assert.equal(potionShortfall({ gold: 0 }), "");
  // 90 金药水、单只 45 金、身上 0 金 → 还差 2 只
  assert.equal(potionShortfall({ gold: 0 }, 45), "还差 2 只");
  // 身上已有 60 金、单只 45 → 还差 1 只（向上取整，不能报 0）
  assert.equal(potionShortfall({ gold: 60 }, 45), "还差 1 只");
  // 单只比药水贵：还是一只
  assert.equal(potionShortfall({ gold: 0 }, REVIVE_POTION_PRICE * 3), "还差 1 只");
  // 差十几只：封顶「9+」，控宽
  assert.equal(potionShortfall({ gold: 0 }, 5), "还差 9+ 只");
  assert.equal(potionShortfall({ gold: 0 }, 1), "还差 9+ 只");

  // 组合口径：出口与只数是两片，只数是**最低优先级**（宽裕出现、紧张先丢）
  const { reviveTip } = await import("../../game/src/death-cause.js");
  // 出口/只数只在「本图连死 ≥8 次（同因 ≥3 时要 8 次）」才出现，构造同图 8 条、死因交替的上下文。
  const rows = Array.from({ length: 8 }, (_, i) => ({ killer: i % 2 ? "中毒" : "沙蝎王", mapId: "c01-01" }));
  // 单只 45 金 → 还差 2 只（预算 38：四片 32 字，装得下）
  assert.equal(reviveTip(rows, { gold: 0 }, [], 38, map([40, 50])), "备解毒药 · 本图连死 8 次 · 打怪攒药钱 · 还差 2 只");
  // 没有地图：只数不报，其余与 0.11.294 逐字一致
  assert.equal(reviveTip(rows, { gold: 0 }, [], 38), "备解毒药 · 本图连死 8 次 · 打怪攒药钱");
  // 宽度只够 @24：keep 4 的「还差 2 只」留下，keep 2 的「本图连死 8 次」让位（动作 > 统计）
  assert.equal(reviveTip(rows, { gold: 0 }, [], 24, map([40, 50])), "备解毒药 · 打怪攒药钱 · 还差 2 只");
  // 买得起药时不报只数，次数回来
  assert.equal(reviveTip(rows, { gold: 200 }, [], 24, map([40, 50])), "备解毒药 · 本图连死 8 次 · 按 F 买药");
  assert.equal(reviveTip(rows, { gold: 0 }, [], 6, map([40, 50])), "备解毒药");
});

// 0.11.542：深层药水 72 金口径必须贯通到复活提示——出口「买得起吗」与「还差几只」都用深层价。
// 旧实现两处都写死城镇 90：身上 80 金在深层明明能买，却判成「打怪攒药钱」，只数也多算。
test("reviveSegments / reviveTip：深层地图按 72 金判买得起与还差只数，城镇仍按 90 金", async () => {
  const { reviveTip, potionShortfall, reviveExitText, REVIVE_POTION_PRICE } = await import("../../game/src/death-cause.js");
  const { DEEP_POTION_PRICE, POTION_PRICE, potionPriceFor } = await import("../../game/src/config.js");
  assert.equal(POTION_PRICE, 90);
  assert.equal(DEEP_POTION_PRICE, 72);
  assert.equal(REVIVE_POTION_PRICE, POTION_PRICE, "城镇复活提示药水价仍取城镇价");
  assert.equal(potionPriceFor("abyss-F40"), DEEP_POTION_PRICE);
  assert.equal(potionPriceFor("stage_40"), POTION_PRICE);
  assert.equal(potionPriceFor(undefined), POTION_PRICE);

  const deepRows = Array.from({ length: 8 }, (_, i) => ({ killer: i % 2 ? "中毒" : "沙蝎王", mapId: "abyss-F40" }));
  const townRows = deepRows.map((row) => ({ ...row, mapId: "stage_1" }));
  const deepMap = { id: "abyss-F40", monsterTypes: [{ gold: 36 }, { gold: 36 }] };
  const townMap = { id: "stage_1", monsterTypes: [{ gold: 36 }, { gold: 36 }] };
  // 80 金：城镇 90 买不起，深层 72 买得起——出口片段必须跟着地图走。
  assert.match(reviveTip(townRows, { gold: 80 }, [], 38, townMap), /打怪攒药钱/);
  assert.match(reviveTip(deepRows, { gold: 80 }, [], 38, deepMap), /按 F 买药$/);
  assert.equal(reviveExitText({ gold: 80 }, DEEP_POTION_PRICE), "按 F 买药");
  assert.equal(reviveExitText({ gold: 80 }, POTION_PRICE), "打怪攒药钱");
  // 36 金：深层差 36 → 单只 36 金只差 1 只；城镇差 54 → 2 只（旧实现两层都按 90 算成 2 只）。
  assert.equal(reviveTip(deepRows, { gold: 36 }, [], 38, deepMap), "备解毒药 · 本图连死 8 次 · 打怪攒药钱 · 还差 1 只");
  assert.equal(reviveTip(townRows, { gold: 36 }, [], 38, townMap), "备解毒药 · 本图连死 8 次 · 打怪攒药钱 · 还差 2 只");
  assert.equal(potionShortfall({ gold: 36 }, 36, DEEP_POTION_PRICE), "还差 1 只");
  // 刚好 72 金：深层已够买（不再报只数），城镇仍不够。
  assert.equal(reviveTip(deepRows, { gold: DEEP_POTION_PRICE }, [], 38, deepMap), "备解毒药 · 本图连死 8 次 · 按 F 买药");
  assert.match(reviveTip(townRows, { gold: DEEP_POTION_PRICE }, [], 38, townMap), /打怪攒药钱 · 还差 1 只/);
});

test("deathProfile：本趟死法分布按归一类别计数，≥2 次才报、最多 3 类", async () => {
  const { deathProfile } = await import("../../game/src/death-cause.js");
  const d = (killer, underfoot = null) => ({ killer, underfoot });

  // 归一：underfoot 优先于 killer；killer 含「中毒/毒层」归到「中毒」；其余保留原怪名
  const rows = [
    d("中毒"),
    d("毒层灼烧"),
    d("熔岩", "lava"),
    d("岩浆", "lava"),
    d("裂碑领主·反伤"),
    d("裂碑领主·反伤"),
    d("裂碑领主·反伤"),
    d("石甲守卫"),
    d("骨弓手"),
    d("血祭司")
  ];
  assert.deepEqual(deathProfile(rows), [
    { label: "裂碑领主·反伤", count: 3 },
    { label: "中毒", count: 2 },
    { label: "脚下危险区", count: 2 }
  ]);
  // 只出现 1 次的不进分布（单次死亡没有统计意义）
  assert.ok(!deathProfile(rows).some((row) => row.label === "石甲守卫"));
  // limit / min 可覆盖；空表 / 老档缺字段返回空数组，不抛
  assert.deepEqual(deathProfile(rows, { limit: 1 }), [{ label: "裂碑领主·反伤", count: 3 }]);
  assert.deepEqual(deathProfile(rows, { min: 1, limit: 9 }).length, 6);
  assert.deepEqual(deathProfile([]), []);
  assert.deepEqual(deathProfile(undefined), []);
  assert.deepEqual(deathProfile([{}, { killer: "   " }, null, "脏行"]), []);
  // 并列时按先出现排序（不制造随机波动）
  assert.deepEqual(deathProfile([d("甲"), d("甲"), d("乙"), d("乙")]), [
    { label: "甲", count: 2 },
    { label: "乙", count: 2 }
  ]);
});

test("goldShortfall：按任意商品价格报「还差几只」，价格缺省与药水同源", async () => {
  const { goldShortfall, potionShortfall, mapGoldPerKill, REVIVE_POTION_PRICE } = await import("../../game/src/death-cause.js");
  // 缺省价格 = 药水价：与 potionShortfall 逐字一致（同一份口径，不许漂移）
  for (const gold of [0, 30, 60, 89, 90, 500]) {
    for (const per of [0, 1, 5, 37, 45, 200]) {
      assert.equal(goldShortfall({ gold }, per), potionShortfall({ gold }, per), `gold=${gold} per=${per}`);
    }
  }
  // 任意价格：黑铁矿石 60 金、身上 30 金、单只 37 → 还差 1 只（ceil(30/37)=1）
  assert.equal(goldShortfall({ gold: 30 }, 37, 60), "还差 1 只");
  // 词缀重铸卷 200 金、身上 0 金、单只 37 → 还差 6 只（ceil(200/37)=6）
  assert.equal(goldShortfall({ gold: 0 }, 37, 200), "还差 6 只");
  // 买得起 → 空串；脏价格退回药水价（不抛、不出现「还差 0 只」）
  assert.equal(goldShortfall({ gold: 90 }, 37, 60), "");
  assert.equal(goldShortfall({ gold: 0 }, 37, 0), "还差 3 只");
  assert.equal(goldShortfall({ gold: 0 }, 37, NaN), "还差 3 只");
  assert.equal(goldShortfall({ gold: 0 }, 37, -50), "还差 3 只");
  assert.equal(goldShortfall({ gold: 0 }, 37, REVIVE_POTION_PRICE), "还差 3 只");
  // 拿不到金币口径（图未加载）：任何价格都不报
  assert.equal(goldShortfall({ gold: 0 }, 0, 60), "");

  // mapGoldPerKill 现在对外可用：均值、下限 1、空表 0
  assert.equal(mapGoldPerKill({ monsterTypes: [{ gold: 36 }, { gold: 37 }, { gold: 38 }] }), 37);
  assert.equal(mapGoldPerKill({ monsterTypes: [{ gold: 0 }] }), 1);
  assert.equal(mapGoldPerKill({ monsterTypes: [] }), 0);
  assert.equal(mapGoldPerKill(undefined), 0);
});

// 0.11.548：深层难度档金币系数（烬火 ×1.15 / 灰烬 ×1.4）必须进「单只怪金币均值」，
// 否则商店「还差 N 只」与复活提示会按未加成金币多报；猎金祝福仍按原口径不提前计入。
test("mapGoldPerKill：深层按当前难度档金币系数折算单只均值，主线与未解锁档不变", async () => {
  const { mapGoldPerKill } = await import("../../game/src/death-cause.js");
  const { setState } = await import("../../game/src/runtime.js");
  const map = { id: "abyss-F40", abyssFloor: 40, monsterTypes: [{ gold: 100 }, { gold: 100 }] };
  // 显式参数：不与全局存档耦合
  assert.equal(mapGoldPerKill({ monsterTypes: [{ gold: 100 }] }, { floor: 20, tierId: "ember" }), 115);
  assert.equal(mapGoldPerKill({ monsterTypes: [{ gold: 100 }] }, { floor: 20, tierId: "ashen" }), 140);
  // 不在深层时难度系数不生效；未知档位按 ×1
  assert.equal(mapGoldPerKill({ monsterTypes: [{ gold: 100 }] }, { floor: 0, tierId: "ashen" }), 100);
  assert.equal(mapGoldPerKill({ monsterTypes: [{ gold: 100 }] }, { floor: 20, tierId: "unknown" }), 100);
  // 逐只取整后再平均，与击杀结算的 Math.round(gold * mult) 同口径
  assert.equal(mapGoldPerKill({ monsterTypes: [{ gold: 10 }, { gold: 11 }] }, { floor: 40, tierId: "ember" }), 13);
  // 运行时从 state.difficulty + 通关数/深层纪录解析难度：未解锁的灰烬回退常规
  const mapProgress = Object.fromEntries(Array.from({ length: 100 }, (_, i) => [`stage_${i + 1}`, { completed: true }]));
  setState({ difficulty: "ashen", abyssBest: 40, mapProgress });
  try {
    assert.equal(mapGoldPerKill(map), 140);
    assert.equal(mapGoldPerKill({ ...map, abyssFloor: 0 }), 100);
    // 复活提示走同一条 mapGoldPerKill：72 金 / 每只 14 金 → 还差 6 只（旧口径 10 金/只 → 8 只）
    const { reviveTip } = await import("../../game/src/death-cause.js");
    const rows = Array.from({ length: 8 }, (_, i) => ({ killer: i % 2 ? "中毒" : "沙蝎王", mapId: "abyss-F40" }));
    const deep = { id: "abyss-F40", abyssFloor: 40, monsterTypes: [{ gold: 10 }] };
    assert.equal(reviveTip(rows, { gold: 0 }, [], 38, deep), "备解毒药 · 本图连死 8 次 · 打怪攒药钱 · 还差 6 只");
  } finally {
    setState({ difficulty: "ashen", abyssBest: 0, mapProgress: {} });
    assert.equal(mapGoldPerKill(map), 100, "灰烬未解锁时应回退常规 ×1");
    setState(null);
  }
});

test("causeLineText：≥2 类死法报前两类「主要死法」，只有一类沿用「主要死因」", async () => {
  const { causeLineText } = await import("../../game/src/death-cause.js");
  const d = (killer, underfoot = null) => ({ killer, underfoot });

  // 单一死法：保持 0.11.273 的措辞逐字不变（横幅老用例与玩家习惯都靠它）
  assert.equal(causeLineText([d("中毒"), d("中毒"), d("地面危险区")], 3), "主要死因：中毒 ×2");
  // 两类齐过门槛：换成分布，取前两类，脚下次于中毒
  assert.equal(
    causeLineText([d("中毒"), d("中毒"), d("中毒"), d("熔岩", "lava"), d("岩浆", "lava")], 5),
    "主要死法：中毒×3 · 脚下危险区×2"
  );
  // 三类都有 ≥2：limit 默认只报前两类（390px 一行放得下）
  assert.equal(
    causeLineText([d("中毒"), d("中毒"), d("熔岩", "lava"), d("熔岩", "lava"), d("沙蝎王"), d("沙蝎王")], 6),
    "主要死法：中毒×2 · 脚下危险区×2"
  );
  // limit 可放宽到 3 类（字幕将来变宽时用）
  assert.match(
    causeLineText([d("中毒"), d("中毒"), d("熔岩", "lava"), d("熔岩", "lava"), d("沙蝎王"), d("沙蝎王")], 6, { limit: 3 }),
    /沙蝎王×2$/
  );
  // 边界：死亡 <2 次 / 无数据 / 脏值一律空串（不编造）
  assert.equal(causeLineText([d("中毒")], 1), "");
  assert.equal(causeLineText([], 0), "");
  assert.equal(causeLineText(undefined, 5), "");
  assert.equal(causeLineText([{}, null, "脏行"], 3), "");
});

test("runSummary：≥2 类死法时报「死法 前两类」，单一死法仍用「主要死因」", () => {
  // 两类：中毒 3 + 脚下危险区 2（underfoot 优先于 killer）
  const two = {
    player: { abyssFloors: 12, abyssSec: 3600, deaths: 5, abyssDeathsAt: 0 },
    diagnostics: {
      deaths: [
        { killer: "中毒" },
        { killer: "中毒" },
        { killer: "中毒" },
        { killer: "熔岩", underfoot: "lava" },
        { killer: "岩浆", underfoot: "lava" }
      ]
    }
  };
  assert.equal(runSummary(two), "本趟清层 12 层 · 层均 5.0 分 · 深层死亡 5 次 · 死法 中毒×3 · 脚下危险区×2");
  // 三类时只取前两类（小结是窄条）
  const three = {
    player: { abyssFloors: 4, deaths: 6, abyssDeathsAt: 0 },
    diagnostics: {
      deaths: [
        { killer: "中毒" },
        { killer: "中毒" },
        { killer: "熔岩", underfoot: "lava" },
        { killer: "熔岩", underfoot: "lava" },
        { killer: "沙蝎王" },
        { killer: "沙蝎王" }
      ]
    }
  };
  assert.equal(runSummary(three), "本趟清层 4 层 · 深层死亡 6 次 · 死法 中毒×2 · 脚下危险区×2");
});

// 0.11.299：本局主线卡关——历来卡层只覆盖深层，主线这条只能从本局死亡上下文（含 mapId）派生。
test("topStuckStages：按关序号计数，门槛 3 次，次数降序、同数按关序号升序", () => {
  const rows = [];
  for (let i = 0; i < 3; i += 1) rows.push({ mapId: "stage_047" });
  for (let i = 0; i < 5; i += 1) rows.push({ mapId: "stage_088" });
  for (let i = 0; i < 4; i += 1) rows.push({ mapId: "stage_012" });
  for (let i = 0; i < 2; i += 1) rows.push({ mapId: "stage_099" }); // 不到门槛，不上榜
  // limit 默认 2：88（5 次）> 12（4 次），47（3 次）被截掉
  assert.deepEqual(topStuckStages(rows), [
    { stage: 88, count: 5 },
    { stage: 12, count: 4 }
  ]);
  // 同数按关序号升序，limit 可放宽
  assert.deepEqual(
    topStuckStages([...Array(3)].map(() => ({ mapId: "stage_060" })).concat([...Array(3)].map(() => ({ mapId: "stage_010" }))), {
      limit: 3
    }),
    [
      { stage: 10, count: 3 },
      { stage: 60, count: 3 }
    ]
  );
});

test("topStuckStages：深层层 / 起始手工图 / 脏 mapId 一律不计，空输入返回空数组", () => {
  const rows = [
    { mapId: "abyss-F47" }, // 深层的卡关看 abyssDeathLog，不在这里重复统计
    { mapId: "abyss-F47" },
    { mapId: "abyss-F47" },
    { mapId: "ash_outskirts" },
    { mapId: "ash_outskirts" },
    { mapId: "ash_outskirts" },
    { mapId: "stage_000" }, // 关序号越界
    { mapId: "stage_000" },
    { mapId: "stage_000" },
    { mapId: "stage_101" },
    { mapId: "stage_101" },
    { mapId: "stage_101" },
    { mapId: null },
    { mapId: undefined },
    { mapId: 47 },
    {}
  ];
  assert.deepEqual(topStuckStages(rows), []);
  assert.deepEqual(topStuckStages([]), []);
  assert.deepEqual(topStuckStages(null), []);
  // 门槛脏值退回默认 3，不允许 0/负数把「死 0 次」的图拉上榜
  assert.deepEqual(topStuckStages([{ mapId: "stage_007" }], { min: 0, limit: -1 }), []);
});
