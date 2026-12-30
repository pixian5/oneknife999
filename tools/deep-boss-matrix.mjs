// 0.11.456：深层首领可完成性矩阵闸门。
//
// 起因（连续三轮误判）：0.11.451 判「F40 不可完成」、0.11.453 判「F60 是真墙」、0.11.454 才发现
// 两者都是探针/跑尸问题。三次都是**单点测量**——只看一层，任何异常都无从对照。
// 这里一次跑完整条曲线（默认 F60 / F100 / F200），并用纯函数校验形状：
//   1) 必须全部击杀；
//   2) 击杀时长随层单调不减（容差 15%：行动作抖动）；
//   3) 死亡次数随层单调不减（容差 1 次）。
// 形状不对就报「断崖/倒挂」，而不是等人肉翻单次读数。
//
// 用法：
//   node tools/deep-boss-matrix.mjs                 # 默认 60,100,200（约 4 分钟）
//   FLOORS=60,100,150,200,300 node tools/deep-boss-matrix.mjs   # 全段（约 8 分钟）
//   SECS=240 MAX_SECONDS=300 TIER=ember              # 覆盖单层参数
import { spawnSync } from "node:child_process";
import process from "node:process";

const FLOORS = (process.env.FLOORS || "60,100,200")
  .split(",")
  .map((item) => Number(item))
  .filter((item) => Number.isFinite(item) && item > 0);
const SECS = Number(process.env.SECS || 240);
const MAX_SECONDS = Number(process.env.MAX_SECONDS || 240);
const TIER = process.env.TIER || "ember";
// 时长容差与死亡容差：2 核机器同配置抖动约 ±10%，放松到 15% 只抓真断崖。
const TIME_TOLERANCE = Number(process.env.TIME_TOLERANCE || 0.15);
const DEATH_TOLERANCE = Number(process.env.DEATH_TOLERANCE || 1);

/** 判据纯函数（不碰浏览器，单测直接调）。 */
export function judgeMatrix(rows, opts = {}) {
  const timeTol = opts.timeTolerance ?? TIME_TOLERANCE;
  const deathTol = opts.deathTolerance ?? DEATH_TOLERANCE;
  const problems = [];
  if (!rows.length) problems.push("没有可用读数");
  for (const row of rows) {
    if (!row.killed) problems.push(`F${row.floor} 未击杀（${row.secs}s 后剩 ${row.pctEnd}%）`);
  }
  for (let i = 1; i < rows.length; i += 1) {
    const prev = rows[i - 1];
    const cur = rows[i];
    if (!prev.killed || !cur.killed) continue;
    const prevSecs = prev.killSeconds;
    const curSecs = cur.killSeconds;
    if (curSecs < prevSecs * (1 - timeTol)) {
      problems.push(
        `F${cur.floor} 比 F${prev.floor} 更快（${curSecs}s vs ${prevSecs}s，超出 ${Math.round(timeTol * 100)}% 容差）——层数越深反而越轻松`
      );
    }
    if (cur.deaths + deathTol < prev.deaths) {
      problems.push(`F${cur.floor} 死亡 ${cur.deaths} 次少于 F${prev.floor} 的 ${prev.deaths} 次（容差 ${deathTol}）——安全梯度倒挂`);
    }
  }
  return problems;
}

function runFloor(floor) {
  const args = ["tools/deep-boss-run.cjs", "--json"];
  const result = spawnSync(process.execPath, args, {
    env: {
      ...process.env,
      FLOOR: String(floor),
      SECS: String(SECS),
      MAX_SECONDS: String(MAX_SECONDS),
      MAX_DEATHS: "99",
      ALLOW_SHARED_RUN: "1",
      TIER
    },
    encoding: "utf8",
    maxBuffer: 8 * 1024 * 1024
  });
  const text = `${result.stdout || ""}${result.stderr || ""}`;
  const line = text.split("\n").find((item) => item.includes("BOSS-RUN {"));
  if (!line) return { floor, killed: false, killSeconds: null, deaths: 0, pctEnd: null, error: text.trim().slice(-400) };
  const data = JSON.parse(line.slice(line.indexOf("BOSS-RUN ") + "BOSS-RUN ".length));
  return {
    floor,
    killed: Boolean(data.killed),
    killSeconds: data.killSeconds,
    deaths: data.deaths ?? 0,
    pctEnd: data.bossHpPctEnd,
    dps: data.dps,
    incoming: data.incomingPerSecond
  };
}

if (process.argv[1] && process.argv[1].endsWith("deep-boss-matrix.mjs")) {
  const rows = [];
  for (const floor of FLOORS) {
    const row = runFloor(floor);
    rows.push(row);
    const label = row.killed ? `${row.killSeconds}s` : `未完成(${row.pctEnd}%)`;
    console.log(`[matrix] F${String(floor).padEnd(4)} ${label.padEnd(14)} 死 ${row.deaths} · DPS ${row.dps ?? "-"}`);
    if (row.error) console.error(`[matrix] F${floor} 读数缺失：${row.error}`);
  }
  const problems = judgeMatrix(rows);
  const summary = { tier: TIER, floors: FLOORS, rows, problems };
  if (problems.length) {
    for (const item of problems) console.error(`[matrix] FAIL ${item}`);
    console.log(`MATRIX ${JSON.stringify(summary)}`);
    process.exit(3);
  }
  console.log(
    `[matrix] PASS ${rows.length} 层全部可完成且形状单调（时长容差 ${Math.round(TIME_TOLERANCE * 100)}% / 死亡容差 ${DEATH_TOLERANCE}）`
  );
  console.log(`MATRIX ${JSON.stringify(summary)}`);
}
