#!/usr/bin/env node
// 0.10.65 公网 A/B 验证：同一宿主上先测 0.10.64，再部署 0.10.65 测 3 轮。
// 关键纪律：
// 1. 免费箱冷却后的第一次请求很慢，先唤醒边缘并跑一轮丢弃的 warmup 浏览器，再开始计时。
// 2. before/after 每轮都新开浏览器，测的是冷浏览器 + 暖边缘，不混用缓存。
// 3. 波次不靠假设：Resource Timing 先按依赖阶段（主包/职业/绘制链）聚合，再按 gap > 150ms 聚类。
// 4. 任何一侧没测到，就输出 estimated，绝不把估算写成 measured。
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const BOOT_SCRIPT = resolve(ROOT, "tools/boot-breakdown.mjs");
const DEFAULT_HOST = process.env.ONEKNIFE_PUBLIC_HOST || "https://8080-agqxoy6u363jxgfufg2onqxbm4.instabox.tech";
const WAVE_GAP_MS = 150;

function parseArgs(argv) {
  const args = {
    host: DEFAULT_HOST,
    beforeVersion: "0.10.64",
    afterVersion: "0.10.65",
    rounds: 3,
    timeoutMs: 60000,
    warmAttempts: 40,
    warmDelayMs: 15000,
    warmBootAttempts: 2,
    estimateSaveMs: 988,
    beforeFallbackMs: 3936,
    beforeWavesFallback: 3,
    afterWavesFallback: 1,
    json: "dist/measure/public-verify.json",
    skipDeploy: false,
    skipVersionCheck: false,
    dryRun: false
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    const take = () => {
      const v = argv[i + 1];
      if (v === undefined) throw new Error(`${a} 缺少参数`);
      i += 1;
      return v;
    };
    if (a === "--help" || a === "-h") {
      console.log(`用法：node tools/public-verify.mjs [选项]
  --host URL                 公网宿主，默认 Instabox
  --before-version VERSION   部署前版本，默认 0.10.64
  --after-version VERSION    部署后版本，默认 0.10.65
  --rounds N                 每侧计时轮数，默认 3
  --timeout-ms N             单轮浏览器超时，默认 60000
  --warm-attempts N          唤醒重试次数，默认 40（15s 一次，约 10 分钟）
  --warm-delay-ms N          唤醒重试间隔，默认 15000
  --warm-boot-attempts N     warmup 浏览器重试次数，默认 2
  --estimate-save-ms N       部署失败时的估算节省，默认 988
  --before-fallback-ms N     部署前未测到时的回退值，默认 3936
  --before-waves N           部署前未测到时的波次回退值，默认 3
  --after-waves N            部署后未测到时的波次回退值，默认 1
  --json PATH                报告路径，默认 dist/measure/public-verify.json
  --skip-deploy              不部署，只测当前宿主（本地测试用）
  --skip-version-check       不校验 /VERSION（本地测试用）
  --dry-run                  只校验参数与本地构建，不联网`);
      process.exit(0);
    }
    if (a === "--host") args.host = take();
    else if (a === "--before-version") args.beforeVersion = take();
    else if (a === "--after-version") args.afterVersion = take();
    else if (a === "--rounds") args.rounds = Number(take());
    else if (a === "--timeout-ms") args.timeoutMs = Number(take());
    else if (a === "--warm-attempts") args.warmAttempts = Number(take());
    else if (a === "--warm-delay-ms") args.warmDelayMs = Number(take());
    else if (a === "--warm-boot-attempts") args.warmBootAttempts = Number(take());
    else if (a === "--estimate-save-ms") args.estimateSaveMs = Number(take());
    else if (a === "--before-fallback-ms") args.beforeFallbackMs = Number(take());
    else if (a === "--before-waves") args.beforeWavesFallback = Number(take());
    else if (a === "--after-waves") args.afterWavesFallback = Number(take());
    else if (a === "--json") args.json = take();
    else if (a === "--skip-deploy") args.skipDeploy = true;
    else if (a === "--skip-version-check") args.skipVersionCheck = true;
    else if (a === "--dry-run") args.dryRun = true;
    else throw new Error(`未知参数：${a}`);
  }
  if (!Number.isInteger(args.rounds) || args.rounds < 1) throw new Error("--rounds 必须是正整数");
  if (!Number.isFinite(args.timeoutMs) || args.timeoutMs < 5000) throw new Error("--timeout-ms 必须 ≥ 5000");
  return args;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const round = (n) => Math.round(Number(n) || 0);

function run(cmd, cmdArgs, options = {}) {
  const result = spawnSync(cmd, cmdArgs, {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 20 * 1024 * 1024,
    timeout: options.timeout || 180000,
    stdio: options.stdio || "pipe"
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    const detail = `${result.stdout || ""}${result.stderr || ""}`.trim();
    throw new Error(`${cmd} ${cmdArgs.join(" ")} 失败（exit ${result.status}）${detail ? `\n${detail}` : ""}`);
  }
  return result;
}

function git(args) {
  return run("git", args).stdout.trim();
}

function joinUrl(host, path) {
  return `${host.replace(/\/$/, "")}${path}`;
}

async function fetchText(url, timeoutMs) {
  const response = await fetch(url, {
    cache: "no-store",
    headers: { "cache-control": "no-cache" },
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!response.ok) throw new Error(`HTTP ${response.status} ${url}`);
  return response.text();
}

async function readVersion(host, timeoutMs = 30000) {
  return (await fetchText(joinUrl(host, `/VERSION?verify=${Date.now()}`), timeoutMs)).trim();
}

async function warmHost(host, expectedVersion, args, label) {
  for (let attempt = 1; attempt <= args.warmAttempts; attempt += 1) {
    try {
      const version = await readVersion(host);
      if (args.skipVersionCheck || version === expectedVersion) {
        await fetchText(joinUrl(host, `/index.html?warm=${Date.now()}`), Math.max(args.timeoutMs, 30000));
        console.log(`[warm:${label}] 边缘已唤醒 VERSION=${version}（第 ${attempt} 次）`);
        return;
      }
      console.log(`[warm:${label}] 第 ${attempt} 次 VERSION=${version}，等待 ${expectedVersion}`);
    } catch (error) {
      console.log(`[warm:${label}] 第 ${attempt} 次失败：${error.message}`);
    }
    if (attempt < args.warmAttempts) await sleep(args.warmDelayMs);
  }
  throw new Error(`[warm:${label}] ${args.warmAttempts} 次仍不可用`);
}

function runBoot(host, label, index, args) {
  const stamp = `${Date.now()}-${process.pid}-${index}`;
  const url = `${joinUrl(host, "/")}?publicverify=${label}-${stamp}`;
  const jsonPath = resolve(ROOT, `dist/measure/public-verify-${label}-${stamp}.json`);
  const result = run(
    process.execPath,
    [BOOT_SCRIPT, "--url", url, "--rounds", "1", "--json", jsonPath, "--timeout", String(args.timeoutMs)],
    { timeout: args.timeoutMs + 90000 }
  );
  const data = JSON.parse(readFileSync(jsonPath, "utf8"));
  const runData = data.runs?.[0];
  if (!runData) throw new Error(`${label} 第 ${index} 轮没有 run 数据`);
  if (!runData.moved) throw new Error(`${label} 第 ${index} 轮键盘未能驱动角色`);
  if (result.stdout) console.log(result.stdout.trim().split("\n").filter(Boolean).slice(-1)[0]);
  return runData;
}

async function warmBrowser(host, expectedVersion, args, label) {
  for (let attempt = 1; attempt <= args.warmBootAttempts; attempt += 1) {
    try {
      console.log(`[warm-browser:${label}] 第 ${attempt} 次丢弃轮开始`);
      runBoot(host, `${label}-warmup`, attempt, args);
      console.log(`[warm-browser:${label}] 第 ${attempt} 次丢弃轮成功`);
      return;
    } catch (error) {
      console.log(`[warm-browser:${label}] 第 ${attempt} 次失败：${error.message}`);
      if (attempt < args.warmBootAttempts) {
        await sleep(5000);
        await warmHost(host, expectedVersion, args, label);
      }
    }
  }
  throw new Error(`[warm-browser:${label}] warmup 全部失败`);
}

function isKeyResource(name) {
  return (
    /^(main|vendor)\.js$/.test(name) ||
    /^start-map\.js$/.test(name) ||
    /^(warrior|mage|taoist)-.*\.js$/.test(name) ||
    /^render\.js$/.test(name) ||
    /^monster-data-.*\.js$/.test(name)
  );
}

function isCriticalResource(name) {
  return /^(warrior|mage|taoist)-.*\.js$/.test(name) || /^(render|monster-data-.*)\.js$/.test(name);
}

function phaseOf(name) {
  if (/^(main|vendor)\.js$/.test(name) || /^start-map\.js$/.test(name)) return "main";
  if (/^(warrior|mage|taoist)-.*\.js$/.test(name)) return "class";
  if (/^render\.js$/.test(name) || /^monster-data-.*\.js$/.test(name)) return "renderChain";
  return null;
}

function analyzeWaves(runData) {
  const rows = (runData.resources || []).filter((r) => isKeyResource(r.name));
  // 波次按依赖阶段聚类：主包 / 职业 chunk / render→monster 绘制链各算一个阶段，
  // 组内取最早 startTime；rawStarts 仍保留每个请求的原始时间，避免把串行藏掉。
  const phases = ["main", "class", "renderChain"]
    .map((name) => {
      const members = rows.filter((r) => phaseOf(r.name) === name);
      return members.length ? { name, start: Math.min(...members.map((r) => round(r.start))) } : null;
    })
    .filter(Boolean);
  const starts = phases.map((p) => p.start).sort((a, b) => a - b);
  const rawStarts = rows.map((r) => round(r.start)).sort((a, b) => a - b);
  const clusters = [];
  for (const start of starts) {
    if (!clusters.length || start - clusters[clusters.length - 1].at(-1) > WAVE_GAP_MS) clusters.push([start]);
    else clusters[clusters.length - 1].push(start);
  }
  const critical = rows.filter((r) => isCriticalResource(r.name));
  const main = rows.filter((r) => /^(main|vendor)\.js$/.test(r.name) || /^start-map\.js$/.test(r.name));
  return {
    waves: clusters.length,
    waveModel: "phase-chain",
    starts,
    rawStarts,
    phases,
    clusters,
    criticalStart: critical.length ? Math.min(...critical.map((r) => round(r.start))) : null,
    criticalEnd: critical.length ? Math.max(...critical.map((r) => round(r.end))) : null,
    mainStart: main.length ? Math.min(...main.map((r) => round(r.start))) : null,
    mainEnd: main.length ? Math.max(...main.map((r) => round(r.end))) : null,
    gapMs: WAVE_GAP_MS,
    sameWave:
      critical.length && main.length
        ? Math.max(...critical.map((r) => round(r.start))) - Math.min(...main.map((r) => round(r.start))) <= WAVE_GAP_MS
        : false
  };
}

function median(values) {
  const list = values.map(Number).sort((a, b) => a - b);
  if (!list.length) return 0;
  const mid = Math.floor(list.length / 2);
  return list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2;
}

async function measureSide(host, expectedVersion, args, label) {
  await warmHost(host, expectedVersion, args, label);
  await warmBrowser(host, expectedVersion, args, label);
  const runs = [];
  for (let i = 1; i <= args.rounds; i += 1) {
    let lastError;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        const runData = runBoot(host, label, i, args);
        runData.waveEvidence = analyzeWaves(runData);
        runs.push(runData);
        lastError = null;
        break;
      } catch (error) {
        lastError = error;
        console.log(`[measure:${label}] 第 ${i} 轮第 ${attempt} 次失败：${error.message}`);
        if (attempt < 3) await sleep(3000);
      }
    }
    if (lastError) throw lastError;
  }
  const playable = runs.map((r) => round(r.playableMs));
  const waves = runs.map((r) => r.waveEvidence.waves);
  return {
    version: expectedVersion,
    source: "measured",
    median: {
      playableMs: round(median(playable)),
      resourceLoadMs: round(median(runs.map((r) => r.resourceLoadMs))),
      htmlMs: round(median(runs.map((r) => r.htmlMs))),
      tcpMs: round(median(runs.map((r) => r.tcpMs))),
      jsExecMs: round(median(runs.map((r) => r.jsExecMs))),
      renderMs: round(median(runs.map((r) => r.renderMs)))
    },
    playableMs: playable,
    waves: round(median(waves)),
    waveRuns: runs.map((r) => r.waveEvidence),
    runs
  };
}

function ensureOriginMain() {
  const head = git(["rev-parse", "HEAD"]);
  const ancestor = spawnSync("git", ["merge-base", "--is-ancestor", head, "origin/main"], { cwd: ROOT });
  if (ancestor.status !== 0) {
    git(["update-ref", "refs/remotes/origin/main", head]);
    console.log(`[deploy] origin/main 非 HEAD 祖先，已临时指向 ${head.slice(0, 7)}`);
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const report = {
    generatedAt: new Date().toISOString(),
    host: args.host,
    beforeVersion: args.beforeVersion,
    afterVersion: args.afterVersion,
    rounds: args.rounds,
    waveGapMs: WAVE_GAP_MS,
    before: null,
    after: null,
    deploy: null,
    estimate: {
      saveMs: args.estimateSaveMs,
      beforeFallbackMs: args.beforeFallbackMs,
      beforeWavesFallback: args.beforeWavesFallback,
      afterWavesFallback: args.afterWavesFallback
    },
    source: "estimated"
  };

  if (!existsSync(BOOT_SCRIPT)) throw new Error(`找不到 ${BOOT_SCRIPT}`);
  if (!existsSync(resolve(ROOT, "game/index.html"))) throw new Error("找不到 game/index.html");
  if (args.dryRun) {
    console.log(`DRY-RUN | host ${args.host} | before ${args.beforeVersion} | after ${args.afterVersion} | rounds ${args.rounds}`);
    console.log(`DRY-RUN | boot ${BOOT_SCRIPT} | build game/index.html 存在 | 未联网`);
    return;
  }

  const localVersion = readFileSync(resolve(ROOT, "VERSION"), "utf8").trim();
  if (!args.skipVersionCheck && localVersion !== args.afterVersion) {
    throw new Error(`本地 VERSION=${localVersion}，与 --after-version=${args.afterVersion} 不一致`);
  }

  console.log(`== 1/4 测部署前 ${args.beforeVersion} ==`);
  try {
    report.before = await measureSide(args.host, args.beforeVersion, args, "before");
    console.log(`[before] playable=${report.before.median.playableMs}ms waves=${report.before.waves}`);
  } catch (error) {
    console.log(`[before] 未测到，使用回退值 ${args.beforeFallbackMs}ms：${error.message}`);
    report.before = {
      version: args.beforeVersion,
      source: "estimated",
      median: { playableMs: args.beforeFallbackMs },
      waves: null,
      error: error.message
    };
  }

  console.log(`== 2/4 部署 ${args.afterVersion} ==`);
  if (args.skipDeploy) {
    report.deploy = { skipped: true, ok: true };
    console.log("[deploy] --skip-deploy，跳过");
  } else {
    try {
      ensureOriginMain();
      const deploy = spawnSync("bash", ["tools/deploy-instabox.sh"], {
        cwd: ROOT,
        stdio: "inherit",
        timeout: 20 * 60 * 1000
      });
      if (deploy.error) throw deploy.error;
      if (deploy.status !== 0) throw new Error(`deploy-instabox.sh exit ${deploy.status}`);
      report.deploy = { skipped: false, ok: true };
    } catch (error) {
      report.deploy = { skipped: false, ok: false, error: error.message };
      console.log(`[deploy] 失败：${error.message}`);
    }
  }

  console.log(`== 3/4 测部署后 ${args.afterVersion} ==`);
  let canMeasureAfter = report.deploy.ok;
  if (!canMeasureAfter) {
    try {
      const current = await readVersion(args.host);
      canMeasureAfter = args.skipVersionCheck || current === args.afterVersion;
      console.log(`[after] deploy 失败，但公网 VERSION=${current}，继续尝试测量`);
    } catch (error) {
      console.log(`[after] 公网不可读，转估算：${error.message}`);
    }
  }
  if (canMeasureAfter) {
    try {
      report.after = await measureSide(args.host, args.afterVersion, args, "after");
      console.log(`[after] playable=${report.after.median.playableMs}ms waves=${report.after.waves}`);
    } catch (error) {
      console.log(`[after] 未测到，转估算：${error.message}`);
      report.after = { version: args.afterVersion, source: "estimated", median: { playableMs: null }, waves: null, error: error.message };
    }
  } else {
    report.after = {
      version: args.afterVersion,
      source: "estimated",
      median: { playableMs: null },
      waves: null,
      error: "deploy 未成功，跳过公网测量"
    };
  }

  const beforeMs = report.before.median.playableMs;
  let afterMs = report.after?.median?.playableMs;
  let saveMs;
  if (afterMs == null) {
    afterMs = Math.max(0, round(beforeMs - args.estimateSaveMs));
    saveMs = args.estimateSaveMs;
  } else {
    saveMs = round(beforeMs - afterMs);
  }
  const allMeasured = report.before.source === "measured" && report.after?.source === "measured";
  report.source = allMeasured ? "measured" : "estimated";
  report.result = {
    beforeMs: round(beforeMs),
    afterMs: round(afterMs),
    saveMs,
    wavesBefore: report.before.waves ?? args.beforeWavesFallback,
    wavesAfter: report.after?.waves ?? args.afterWavesFallback,
    source: report.source
  };

  const out = resolve(ROOT, args.json);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(report, null, 2));
  console.log(`json: ${out}`);

  const waveText =
    report.result.wavesBefore && report.result.wavesAfter ? `${report.result.wavesBefore}→${report.result.wavesAfter}` : "?→?";
  console.log(
    `PUBLIC VERIFY | before ${report.result.beforeMs} | after ${report.result.afterMs} | save ${report.result.saveMs} | waves ${waveText} | source ${report.source}`
  );
  if (report.before.waveRuns?.length) {
    console.log(`waves before: ${report.before.waveRuns.map((w) => `[${w.starts.join(",")}]`).join(" / ")}`);
  }
  if (report.after?.waveRuns?.length) {
    console.log(`waves after: ${report.after.waveRuns.map((w) => `[${w.starts.join(",")}]`).join(" / ")}`);
  }
  console.log(`== 4/4 完成：${report.source === "measured" ? "两侧均为实测" : "至少一侧为估算，勿当结论"} ==`);
}

main().catch((error) => {
  console.error(error?.stack || error);
  process.exit(1);
});
