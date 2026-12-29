#!/usr/bin/env node
// 0.11.250：深层目标带闸门（Deep Band Gate）。
//
// 背景：0.11.248–0.11.249 的深层系数全部靠「人工读 tools/abyss-play-sim.mjs 的日志」验收，
// 一旦有人改了 DEEP_DMG_BY_CLASS / capDeepHit / potionRules，没有任何东西会拦住「死亡数回到每层一次」。
// 本脚本把三档 × 三职业的采样收成一张表，并按阈值断言——10 种子跑完约 30–40 秒，
// 足够放进发布前流程（不进 `npm run check`：那里只做静态检查）。
//
// 用法：
//   npm run deep:band                       # 三档 × 三职业 × 10 种子
//   node tools/deep-band.mjs --seeds=4 --from=311 --to=330
//   node tools/deep-band.mjs --tiers=normal,ember
//
// 闸门（可调）：
//   - 硬闸门：任一档任一职业「平均死/层」> 0.7 → FAIL。0.7 是 0.11.249 选系数的上限
//     （最差档灰烬法师 0.7），再高就是「每层必死一次」的死亡循环。
//   - 报告项：最低血最差。死亡一次就会归零，所以它只作报告，不作闸门
//     （0 死才可能 >0，见 0.11.247 的法师 16%）。
//   - 0.11.436 新增「无信号」判定：整张表最大死/层 < NOREF_LEVEL（0.02）时，本闸门在
//     `tests/balance-sim.mjs` 这个**完美走位模型**上量不到任何死亡，此时既不能判 PASS、也不能判
//     「两档手感塌成一样」——它报的是模拟器与真机分叉，退出码 2，并指路 `npm run deep:anchor`。
//     真机对照（abyss-F40 常规档 mage，0.11.438 起默认连按技能）：
//       - 纯普攻：每手 793–803 / 1.12–1.25 手每秒 / 输出 901–990 每秒；
//       - 连按技能：每手 1,237–1,276 / 1.36–1.48 手每秒 / 输出 1,741–1,835 每秒；
//       - 承伤 107–159 每秒。
//     模拟器同层（模板 + 零祝福 + 有技能）每手 2,222 / 1.17 手每秒 ⇒ 输出 2,600 每秒，
//     即**输出侧只差 ×1.4**（早先「输出高 3.2 倍」是锚点只按 X 的伪影），真正分叉在承伤：
//     模拟器 49 每秒 vs 真机 107–159 每秒。器物贴不上人是死亡被抹平成 0 的主因。
//   - 0.11.253 新增「档位单调」闸门：同职业下 常规 ≤ 烬火 ≤ 灰烬 不得倒挂，
//     且最难档的均值必须比中间档明显更狠（≥ MONO_GAP）。0.11.252 之前灰烬道士 0.5
//     与烬火道士 0.5 打平——那只靠人眼看表才发现，现在由闸门拦。
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const args = process.argv.slice(2);
const argValue = (name, fallback) => {
  const hit = args.find((arg) => arg.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};

// 0.11.443：打法口径。同一套闸门要能分别回答三个问题：
//   ① 默认（ENGAGE 未设）=「站射程只普攻」——主力打法，硬闸门 + 单调；
//   ② ENGAGE=0.5 =「一半时间贴脸」——真实玩家的混合打法，硬闸门 + 单调；
//   ③ ENGAGE=melee =「100% 贴脸」——最坏上界，只作观察（`--mono=0` 跳过单调，阈值另给）。
const SCENARIO = (() => {
  const raw = String(process.env.ENGAGE || "").trim();
  if (raw === "melee") return "100% 贴脸（上界，只观察）";
  const n = Number(raw);
  if (Number.isFinite(n) && n > 0) return `${Math.round(Math.min(1, n) * 100)}% 贴脸（混合打法）`;
  return "站射程只普攻（主力打法）";
})();
const ENFORCE_MONO = String(argValue("mono", "1")).trim() !== "0";

const TIERS = String(argValue("tiers", "normal,ember,ashen"))
  .split(",")
  .map((item) => item.trim())
  .filter(Boolean);
const CLASSES = String(argValue("classes", "warrior,mage,taoist"))
  .split(",")
  .map((item) => item.trim())
  .filter(Boolean);
const FROM = Number(argValue("from", "311")) || 311;
const TO = Number(argValue("to", "330")) || 330;
const SEEDS = Math.max(1, Math.min(20, Number(argValue("seeds", "10")) || 10));
// 0.11.250：单档单职业的死亡上限。改这个值等于放宽验收标准，必须同步改 HANDOFF。
// 取 0.8 而不是实测最差的 0.7：10 种子最差是灰烬法师 0.7，但单种子会抖到 0.8 ——
// 闸门要拦「回到每层必死一次」的回归，不是拦种子噪声。显式写 0 也算合法值（不回落默认）。
const MAX_DEATHS = (() => {
  const raw = argValue("max-deaths", "");
  const num = Number(raw);
  return raw !== "" && Number.isFinite(num) ? num : 0.8;
})();

const here = dirname(fileURLToPath(import.meta.url));
const SAMPLER = join(here, "abyss-play-sim.mjs");

// 采样器把自己的行写 stdout、把 runClass 的百图明细静音，所以直接抓 stdout 即可。
const runTier = (tier) =>
  new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [SAMPLER, `--from=${FROM}`, `--to=${TO}`, `--tier=${tier}`, `--classes=${CLASSES.join(",")}`, `--seeds=${SEEDS}`],
      { cwd: join(here, ".."), env: process.env }
    );
    let out = "";
    child.stdout.on("data", (chunk) => {
      out += chunk;
    });
    child.stderr.on("data", (chunk) => {
      out += chunk;
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) return reject(new Error(`tier=${tier} 采样失败（exit ${code}）\n${out.slice(-2000)}`));
      resolve(out);
    });
  });

// 只认采样器最后那行职业汇总：「warrior：F311–F330 平均每层死亡 0.3 次（10 种子均值…）· 最低血最差 F311 5%」
const parseSummary = (text) => {
  const rows = new Map();
  const re = /^(\w+)：F(\d+)–F(\d+) 平均每层死亡 ([\d.]+) 次.*最低血最差 F(\d+) (\d+)%$/gm;
  let hit;
  while ((hit = re.exec(text))) {
    rows.set(hit[1], { deaths: Number(hit[4]), minFloor: Number(hit[5]), minHp: Number(hit[6]) });
  }
  return rows;
};

// 0.11.253：档位单调闸门。灰烬是「最难档」，它的均值必须至少比中间档高这么多，
// 否则说明有人把两档调成了同一个手感（0.11.252 前灰烬道士与烬火道士都是 0.5）。
const MONO_GAP = 0.05;

/** 表里「最难」的那一档（按 TIER_ORDER，其余自定义档排在后面）。 */
function shownRAN(table) {
  const ordered = TIER_ORDER.filter((tier) => table.has(tier));
  const extra = [...table.keys()].filter((tier) => !TIER_ORDER.includes(tier));
  return [...ordered, ...extra].pop() || null;
}
// 0.11.436：整张表的最大死/层低于这个值，说明这一轮测量根本没有死亡信号（不是「难度合格」）。
const NOREF_LEVEL = 0.02;
const TIER_ORDER = ["normal", "ember", "ashen"];

/** 只对同时出现在 TIERS 里的相邻档位做比较，缺档就跳过（--tiers 子集跑时不误报）。 */
function checkMonotonic(table) {
  const problems = [];
  const present = TIER_ORDER.filter((tier) => table.has(tier));
  for (const classId of CLASSES) {
    for (let i = 1; i < present.length; i += 1) {
      const lo = present[i - 1];
      const hi = present[i];
      const a = table.get(lo).get(classId);
      const b = table.get(hi).get(classId);
      if (!a || !b) continue;
      // 倒挂：更难的档反而死得更少 —— 一定是系数配错。
      if (b.deaths + 1e-9 < a.deaths) {
        problems.push(`${classId}：${hi} ${b.deaths.toFixed(1)} < ${lo} ${a.deaths.toFixed(1)}（倒挂）`);
      }
    }
  }
  // 整体均值：最难档 vs 中间档。只有两档以上时才有意义。
  if (present.length >= 2) {
    const mean = (tier) => {
      const values = CLASSES.map((id) => table.get(tier).get(id)?.deaths ?? 0);
      return values.reduce((sum, v) => sum + v, 0) / values.length;
    };
    const top = present[present.length - 1];
    const mid = present[present.length - 2];
    const gap = mean(top) - mean(mid);
    if (gap < MONO_GAP) {
      problems.push(`${top} 均值 ${mean(top).toFixed(2)} 未比 ${mid} ${mean(mid).toFixed(2)} 高出 ${MONO_GAP}（两档手感塌成一样）`);
    } else {
      process.stdout.write(`[deep-band] 档位梯度 ${mid} ${mean(mid).toFixed(2)} → ${top} ${mean(top).toFixed(2)}（+${gap.toFixed(2)}）\n`);
    }
  }
  return problems;
}

// 0.11.253：--mock 用假数据直接把矩阵喂进闸门（单测用，秒级验证闸门本身会不会响）。
// 格式：--mock="normal:0.1/0/0,ember:0.3/0.4/0.2,ashen:0.3/0.5/0.4"（按 --classes 的顺序）。
const MOCK = argValue("mock", "");
function mockTable(spec) {
  const out = new Map();
  for (const chunk of spec.split(",")) {
    const [tier, values] = chunk.split(":");
    if (!tier || !values) continue;
    const nums = values.split("/").map((v) => Number(v));
    const rows = new Map();
    CLASSES.forEach((classId, index) => {
      rows.set(classId, { deaths: nums[index] ?? 0, minFloor: FROM, minHp: 0 });
    });
    out.set(tier, rows);
  }
  return out;
}

const table = MOCK ? mockTable(MOCK) : new Map();
for (const tier of MOCK ? [] : TIERS) {
  const rows = parseSummary(await runTier(tier));
  if (rows.size !== CLASSES.length) {
    console.error(`[deep-band] FAIL ${tier}：只解析到 ${rows.size}/${CLASSES.length} 个职业（采样器输出格式变了？）`);
    process.exit(1);
  }
  table.set(tier, rows);
}

const print = (line) => process.stdout.write(`${line}\n`);
// 表里真正有数据的档位（--tiers 子集、--mock 都可能少于 TIERS），按固定顺序排。
const RAN = TIER_ORDER.filter((tier) => table.has(tier));
const EXTRA = [...table.keys()].filter((tier) => !TIER_ORDER.includes(tier));
const shown = [...RAN, ...EXTRA];
print(
  `[deep-band] F${FROM}–F${TO} · ${SEEDS} 种子 · 硬闸门 平均死/层 ≤ ${MAX_DEATHS} · 打法：${SCENARIO}${ENFORCE_MONO ? "" : " · 单调不判"}`
);
print(`档位    ${CLASSES.map((id) => id.padEnd(10)).join("")}`);
let failed = 0;
for (const tier of shown) {
  const rows = table.get(tier);
  const cells = CLASSES.map((classId) => {
    const row = rows.get(classId);
    const bad = row.deaths > MAX_DEATHS;
    if (bad) failed += 1;
    return `${bad ? "✗" : " "}${row.deaths.toFixed(1)}(${row.minHp}%)`.padEnd(10);
  });
  print(`${tier.padEnd(7)} ${cells.join("")}`);
}
if (failed) {
  console.error(`[deep-band] FAIL ${failed} 个「档位 × 职业」超出 ${MAX_DEATHS} 死/层`);
  process.exit(1);
}
// 0.11.436：先判「有没有信号」。全表死亡都 < NOREF_LEVEL 时，单调闸门比的是一堆 0 之间的差值，
// 它每次都会 FAIL 一句「两档手感塌成一样」，但那不是数值问题、是测量问题，长期只会训练人忽略它。
const maxDeaths = Math.max(...[...table.values()].flatMap((rows) => CLASSES.map((classId) => rows.get(classId)?.deaths ?? 0)));
// 0.11.436 补充：比「全 0」更常见的是「最难档全 0、其余档 0.0–0.1」。
// 这种量级（每 10 层才死一次）既不能证明「塌成一样」也不能证明「倒挂」——样本里根本没几个死亡事件，
// 拿 0 与 0.1 比 0.05 的差值是在比对噪声。判定口径：最难档全职业 0 死，且全表最大 < NOREF_WEAK，
// 报 NOREF-WEAK（退出码 2），而不是 FAIL。
const NOREF_WEAK = 0.2;
const topTier = shownRAN(table);
const topAllZero = topTier ? CLASSES.every((classId) => (table.get(topTier).get(classId)?.deaths ?? 0) === 0) : false;
if (maxDeaths >= NOREF_LEVEL && topAllZero && maxDeaths < NOREF_WEAK) {
  console.error(
    `[deep-band] NOREF-WEAK F${FROM}–F${TO}：最难档 ${topTier} 全职业 0 死，全表最大仅 ${maxDeaths.toFixed(2)} 死/层（< ${NOREF_WEAK}）`
  );
  console.error("[deep-band] NOREF-WEAK 这个量级不足以判定档位梯度（0 与 0.1 的差在噪声内），也不足以判 PASS。");
  console.error("[deep-band] NOREF-WEAK 根因同 NOREF：器物贴不上人，模拟器承伤只有真机的 1/2–1/3（0.11.438 真机锚点已证输出侧同量级）。");
  console.error("[deep-band] NOREF-WEAK 下一步：npm run deep:anchor 取真机锚点，把模拟器出手/承伤对齐后再跑本闸门。");
  process.exit(2);
}
if (maxDeaths < NOREF_LEVEL) {
  const minHpCells = [];
  for (const tier of shown) {
    const rows = table.get(tier);
    minHpCells.push(`${tier.padEnd(7)} ${CLASSES.map((classId) => `${rows.get(classId)?.minHp ?? 0}%`.padEnd(10)).join("")}`);
  }
  console.error(
    `[deep-band] NOREF F${FROM}–F${TO} 三档 × ${CLASSES.length} 职业最大死亡 ${maxDeaths.toFixed(2)} 死/层 < ${NOREF_LEVEL}：本区间没有死亡信号`
  );
  console.error("[deep-band] NOREF 这不是「难度合格」，而是 tests/balance-sim.mjs（完美走位模型）与真机分叉：");
  console.error("[deep-band] NOREF 模拟器让法师永远在射程内、怪几乎贴不到人 ⇒ 承伤偏低（真机 107–159/s vs 模拟器 49/s），死亡被抹平成 0。");
  console.error(`[deep-band] NOREF 唯一残存的压力指标（最低血）：${minHpCells.join(" ｜ ")}`);
  console.error(`[deep-band] NOREF 下一步：npm run deep:anchor 量同层真机的每击/出手/承伤，再决定改模拟器还是改系数。`);
  process.exit(2);
}
const monoProblems = ENFORCE_MONO ? checkMonotonic(table) : [];
if (!ENFORCE_MONO) print("[deep-band] 单调检查已跳过（--mono=0）：这一档只作最坏上界观察，不判梯度。");
if (monoProblems.length) {
  for (const item of monoProblems) console.error(`[deep-band] FAIL 档位单调：${item}`);
  process.exit(1);
}
print(`[deep-band] PASS ${shown.length} 档 × ${CLASSES.length} 职业全部在带内（含档位单调）`);
