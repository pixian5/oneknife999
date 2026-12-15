#!/usr/bin/env node
// 发版后 5 分钟值守：每 10 秒轮询 Instabox /VERSION，最多 30 次。
// PASS：读到目标版本立即退出 0。
// FAIL：连续 3 次网络失败、HTTP 非 200 或版本不等于目标；只打印回滚命令与人工检查点，绝不自动回滚。
// --dry：用本地模拟数据跑 3 条样张，不访问网络、不等待 10 秒。
import { setTimeout as sleep } from "node:timers/promises";

const DEFAULT_BASE = "https://8080-agqxoy6u363jxgfufg2onqxbm4.instabox.tech";
const DEFAULT_TARGET = "0.10.73";
const DEFAULT_INTERVAL = 10;
const DEFAULT_TRIES = 30;
const FAIL_STREAK = 3;
const SEMVER = /^\d+\.\d+\.\d+$/;

function failArgs(message) {
  console.error(`[watch] 参数错误：${message}`);
  console.error("用法：npm run release:watch -- [--dry] [--base URL] [--target x.y.z] [--interval 秒] [--tries 次数]");
  process.exit(2);
}

function parseArgs(argv) {
  let dry = false;
  let base = DEFAULT_BASE;
  let target = DEFAULT_TARGET;
  let interval = DEFAULT_INTERVAL;
  let tries = DEFAULT_TRIES;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--dry") {
      dry = true;
    } else if (arg === "--base") {
      base = argv[i + 1];
      i += 1;
      if (!base) failArgs("--base 缺少 URL");
    } else if (arg === "--target") {
      target = argv[i + 1];
      i += 1;
      if (!target) failArgs("--target 缺少版本号");
    } else if (arg === "--interval") {
      interval = Number(argv[i + 1]);
      i += 1;
      if (!Number.isInteger(interval) || interval < 0) failArgs("--interval 必须是非负整数秒");
    } else if (arg === "--tries") {
      tries = Number(argv[i + 1]);
      i += 1;
      if (!Number.isInteger(tries) || tries < 1 || tries > DEFAULT_TRIES) {
        failArgs(`--tries 必须是 1..${DEFAULT_TRIES} 的整数`);
      }
    } else if (arg === "--help" || arg === "-h") {
      console.log("用法：npm run release:watch -- [--dry] [--base URL] [--target x.y.z] [--interval 秒] [--tries 次数]");
      console.log(`默认：每 ${DEFAULT_INTERVAL}s 一次，最多 ${DEFAULT_TRIES} 次；目标 ${DEFAULT_TARGET}。`);
      console.log("--dry：本地模拟 3 条样张，不访问网络。");
      process.exit(0);
    } else {
      failArgs(`未知参数 ${arg}`);
    }
  }

  if (!SEMVER.test(target)) failArgs(`--target 不是 x.y.z：${target}`);
  try {
    new URL(base);
  } catch {
    failArgs(`--base 不是合法 URL：${base}`);
  }
  return { dry, base: base.replace(/\/+$/, ""), target, interval, tries };
}

function timestamp(date = new Date()) {
  // 上海时区固定 +08:00；不依赖运行机器的 TZ。
  const local = new Date(date.getTime() + 8 * 60 * 60 * 1000);
  return `${local.toISOString().slice(0, 19)}+08:00`;
}

function shortVersion(value) {
  return SEMVER.test(value) ? value : "n/a";
}

async function probe(base, target) {
  const started = performance.now();
  try {
    const url = `${base}/VERSION?watch=${Date.now()}`;
    const response = await fetch(url, {
      cache: "no-store",
      redirect: "follow",
      signal: AbortSignal.timeout(8000),
      headers: {
        "user-agent": "oneknife999-release-watch/1.0",
        "cache-control": "no-cache"
      }
    });
    const body = (await response.text()).trim();
    const version = shortVersion(body);
    return {
      status: response.status,
      version,
      ok: response.status === 200 && version === target,
      elapsed: performance.now() - started
    };
  } catch (error) {
    return {
      status: 0,
      version: "n/a",
      ok: false,
      error: error.message,
      elapsed: performance.now() - started
    };
  }
}

function printAttempt(attempt, tries, result, dry = false) {
  const http = result.status === 0 ? "ERR" : String(result.status);
  const reason = result.error ? ` | 原因 ${result.error}` : "";
  console.log(
    `[watch] ${attempt}/${tries} ${timestamp()} | HTTP ${http} | version ${result.version} | ${result.elapsed.toFixed(0)}ms${dry ? " | dry" : ""}${reason}`
  );
}

function printCriteria(interval, tries, target) {
  console.log(
    `SHIP WATCH | interval ${interval}s | tries ${tries} | pass "HTTP 200 且 /VERSION=${target}" | fail "连续 3 次非 200 或版本不符"`
  );
}

function printSummary(result, attempts, tries, target, startedAt, extra = "") {
  const elapsed = ((performance.now() - startedAt) / 1000).toFixed(1);
  console.log(`SHIP WATCH RESULT | ${result} | attempts ${attempts}/${tries} | target ${target} | elapsed ${elapsed}s${extra}`);
}

function printFail(base, target, reason) {
  console.log(`[watch] FAIL：${reason}`);
  console.log("[watch] 回滚：npm run release:rollback -- --to backup/pre-0.10.73");
  console.log(`[watch] 人工确认 1/3：curl -sS -D- "${base}/VERSION" | head -20；确认 HTTP 与正文是否 200/${target}`);
  console.log(
    `[watch] 人工确认 2/3：确认部署日志有 DEPLOY PASS version=${target}，且 release/.all-state.json 已清、refs/remotes/origin/main 已恢复`
  );
  console.log(`[watch] 人工确认 3/3：确认 release/rollback/pre-0.10.73.json 与 tag backup/pre-0.10.73 存在；缺一不要执行上面的 rollback`);
}

function drySamples(target) {
  const parts = target.split(".").map(Number);
  const previous = `${parts[0]}.${parts[1]}.${Math.max(0, parts[2] - 1)}`;
  return [
    { status: 200, version: previous, ok: false, elapsed: 12 },
    { status: 200, version: previous, ok: false, elapsed: 9 },
    { status: 200, version: target, ok: true, elapsed: 11 }
  ];
}

async function main() {
  const { dry, base, target, interval, tries } = parseArgs(process.argv.slice(2));
  const startedAt = performance.now();
  const shownTries = tries === DEFAULT_TRIES ? DEFAULT_TRIES : tries;

  console.log(`[watch] base ${base} | target ${target} | interval ${interval}s | tries ${tries}`);
  printCriteria(interval, shownTries, target);

  if (dry) {
    const samples = drySamples(target);
    for (let i = 0; i < samples.length; i += 1) {
      printAttempt(i + 1, tries, samples[i], true);
      if (samples[i].ok) {
        printSummary("PASS", i + 1, tries, target, startedAt, " | dry y | early-exit y");
        console.log("[watch] 命中目标版本（dry），PASS；提前退出。");
        process.exit(0);
      }
    }
    printFail(base, target, "dry 样张未命中目标（不应发生）");
    printSummary("FAIL", samples.length, tries, target, startedAt, " | dry y");
    process.exit(1);
  }

  let streak = 0;
  let last = null;
  for (let attempt = 1; attempt <= tries; attempt += 1) {
    const result = await probe(base, target);
    last = result;
    printAttempt(attempt, tries, result);

    if (result.ok) {
      printSummary("PASS", attempt, tries, target, startedAt, " | early-exit y");
      console.log(`[watch] 命中 ${target}，PASS；无需继续轮询。`);
      process.exit(0);
    }

    streak += 1;
    if (streak >= FAIL_STREAK) {
      printFail(
        base,
        target,
        `连续 ${FAIL_STREAK} 次未达 ${target}（最后 HTTP ${last.status === 0 ? "ERR" : last.status} / ${last.version}）`
      );
      printSummary("FAIL", attempt, tries, target, startedAt, ` | streak ${streak}`);
      process.exit(1);
    }

    // 固定 10s 起跑节奏：扣掉本次请求耗时，避免 30 次被请求时间拖出 5 分钟窗口。
    if (attempt < tries) await sleep(Math.max(0, interval * 1000 - result.elapsed));
  }

  printFail(base, target, `${tries} 次轮询仍未达 ${target}`);
  printSummary("FAIL", tries, tries, target, startedAt, ` | streak ${streak}`);
  process.exit(1);
}

main().catch((error) => {
  console.error(`[watch] 未预期错误：${error.message}`);
  printSummary("FAIL", 0, DEFAULT_TRIES, DEFAULT_TARGET, performance.now(), " | unexpected");
  process.exit(1);
});
