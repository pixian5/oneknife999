#!/usr/bin/env node
// 发版前外部凭证体检：只读检查 4 项，任一缺失一次性列全；绝不打印密钥值。
// 1) HF_TOKEN 是否存在
// 2) HF 静态仓库能否读（/VERSION）
// 3) Instabox 凭证能否执行无害远端命令
// 4) GitHub / GitCode 推送凭证能否通过 dry-run push 认证（不创建 ref）
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";

const execFileAsync = promisify(execFile);
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const HF_BASE = process.env.ONEKNIFE_HF_URL || "https://xbzsb-oneknife999.static.hf.space";
const INSTABOX_RUN = process.env.INSTABOX_RUN || "/home/user/instabox-run.js";
const PROBE_REF = `refs/heads/__creds_check_${Date.now()}_${process.pid}__`;

const results = [];
const args = process.argv.slice(2);
let channel = "all";
for (let i = 0; i < args.length; i += 1) {
  if (args[i] === "--channel") {
    channel = args[i + 1];
    i += 1;
    if (!["all", "instabox"].includes(channel)) {
      console.error("--channel 只能是 all 或 instabox");
      process.exit(2);
    }
  } else if (args[i] === "--help" || args[i] === "-h") {
    console.log("用法：npm run release:preflight:creds -- [--channel all|instabox]");
    process.exit(0);
  } else {
    console.error(`未知参数：${args[i]}`);
    process.exit(2);
  }
}
const instaboxOnly = channel === "instabox";

function record(name, ok, detail, configure, missingName = null, skip = false) {
  results.push({ name, ok, detail, configure, missingName: ok || skip ? null : missingName || name, skip });
}

function tokenLabel(value) {
  if (!value) return "len 0";
  return `len ${value.length} / 前4 ${value.slice(0, 4)}`;
}

async function run(command, args, options = {}) {
  try {
    const out = await execFileAsync(command, args, {
      cwd: ROOT,
      timeout: 25_000,
      maxBuffer: 2 * 1024 * 1024,
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
      ...options
    });
    return { ok: true, stdout: out.stdout || "", stderr: out.stderr || "" };
  } catch (error) {
    return {
      ok: false,
      timedOut: error.killed === true,
      stdout: error.stdout || "",
      stderr: error.stderr || "",
      code: error.code
    };
  }
}

async function checkHfRepo() {
  try {
    const response = await fetch(`${HF_BASE.replace(/\/+$/, "")}/VERSION`, {
      cache: "no-store",
      headers: { "cache-control": "no-cache", "user-agent": "oneknife999-creds/1.0" },
      signal: AbortSignal.timeout(15_000)
    });
    const body = (await response.text()).trim();
    const ok = response.ok && /^\d+\.\d+\.\d+$/.test(body);
    record(
      "HF_REPO",
      ok,
      ok ? `HTTP ${response.status} / VERSION ${body}` : `HTTP ${response.status}${body ? ` / ${body.slice(0, 60)}` : ""}`,
      "确认 Space xbzsb/oneknife999 可访问，或检查 Hugging Face 网络/仓库状态",
      "HF_REPO"
    );
  } catch (error) {
    record(
      "HF_REPO",
      false,
      `请求失败：${error.name || "Error"}`,
      "确认 Space xbzsb/oneknife999 可访问，或检查 Hugging Face 网络/仓库状态",
      "HF_REPO"
    );
  }
}

async function checkInstabox() {
  if (!existsSync(INSTABOX_RUN)) {
    record("INSTABOX", false, "找不到辅助脚本", "设置 INSTABOX_RUN，或恢复 /home/user/instabox-run.js 及 API key", "INSTABOX_RUN");
    return;
  }
  const result = await run(process.execPath, [INSTABOX_RUN, "printf 'CREDS_OK\\n'"], { timeout: 25_000 });
  const output = `${result.stdout}\n${result.stderr}`;
  const ok = result.ok && output.includes("EXIT:0") && !output.includes("ERR:");
  record(
    "INSTABOX",
    ok,
    ok ? "helper + 远端 EXIT:0" : result.timedOut ? "远端探针超时/冷却" : "helper 或远端命令失败",
    "设置 INSTABOX_RUN，或恢复 helper 内的 API key / 唤醒冷却中的箱子",
    "INSTABOX_CREDS"
  );
}

async function checkPushRemote(remote) {
  const probe = await run("git", ["push", "--dry-run", "--no-verify", "--porcelain", remote, `HEAD:${PROBE_REF}`], {
    timeout: 20_000
  });
  const output = `${probe.stdout}\n${probe.stderr}`;
  const ok = probe.ok && !/fatal:|error:|denied|authentication failed/i.test(output);
  return { remote, ok, timedOut: probe.timedOut };
}

async function checkPush() {
  const remotes = await Promise.all(["origin", "gitcode"].map((remote) => checkPushRemote(remote)));
  const missing = remotes.filter((item) => !item.ok).map((item) => (item.remote === "origin" ? "GITHUB_PUSH" : "GITCODE_PUSH"));
  const detail = remotes.map((item) => `${item.remote} ${item.ok ? "OK" : item.timedOut ? "TIMEOUT" : "FAIL"}`).join(" / ");
  record(
    "PUSH",
    missing.length === 0,
    `${detail}（dry-run，不建 ref）`,
    missing.length ? "更新对应 remote 的 token，确保有 push 权限；GitHub 可用 GITHUB_TOKEN" : "无需",
    missing.join(",") || "PUSH"
  );
}

async function main() {
  const hfToken = process.env.HF_TOKEN || "";
  if (instaboxOnly) {
    record("HF_TOKEN", true, "跳过（Instabox 通道不需要）", "无需", null, true);
    record("HF_REPO", true, "跳过（Instabox 通道不需要）", "无需", null, true);
  } else {
    record(
      "HF_TOKEN",
      Boolean(hfToken),
      hfToken ? `已设置（${tokenLabel(hfToken)}）` : "未设置",
      "export HF_TOKEN=hf_xxx（Hugging Face Space 写权限）",
      "HF_TOKEN"
    );
  }

  const checks = [checkInstabox(), checkPush()];
  if (!instaboxOnly) checks.push(checkHfRepo());
  await Promise.all(checks);

  // 固定 1~4 顺序输出，每项一行：有/缺/跳过 + 缺口名 + 一句话配置。
  const order = ["HF_TOKEN", "HF_REPO", "INSTABOX", "PUSH"];
  const ordered = order.map((name) => results.find((item) => item.name === name));
  for (let i = 0; i < ordered.length; i += 1) {
    const item = ordered[i];
    const status = item.skip ? "跳过" : item.ok ? "有" : "缺";
    const missingName = item.ok || item.skip ? "-" : item.missingName;
    console.log(
      `[creds] ${i + 1}/4 ${item.name}: ${status} | 缺口 ${missingName} | ${item.detail} | 配：${item.ok || item.skip ? "无需" : item.configure}`
    );
  }

  const missing = ordered.filter((item) => !item.ok && !item.skip);
  const names = [...new Set(missing.flatMap((item) => String(item.missingName).split(",")))].join(",");
  console.log(`SHIP CREDS | checks 4 | missing ${missing.length} | names ${names || "-"}`);
  process.exit(missing.length === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(`[creds] 未预期错误：${error.message}`);
  console.log("SHIP CREDS | checks 4 | missing 4 | names HF_TOKEN,HF_REPO,INSTABOX_CREDS,PUSH");
  process.exit(1);
});
