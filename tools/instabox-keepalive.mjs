#!/usr/bin/env node
// Instabox 沙箱长窗口保活/健康判断（0.11.445）。
//
// 背景（真实现场）：免费沙箱长时间无请求会冷却，站点根路径变成 200 + 正文
// `This URL is not published.`，而所有资源 404 —— 部署本身是成功的，只是箱体「睡着了」。
// 于是「部署后隔 20 分钟再冒烟」这种流程会稳定假红。
//
// 用法：
//   node tools/instabox-keepalive.mjs --once                 # 只探一次，适合发版前后快检
//   node tools/instabox-keepalive.mjs --interval=300         # 每 5 分钟探一次，配合长窗口测试
//   HOST=https://xxx.instabox.tech node tools/instabox-keepalive.mjs --once
// 退出码：0 = 活着；2 = 已冷却（需要重新部署）；1 = 网络不可达。
const args = process.argv.slice(2);
const argValue = (name, fallback) => {
  const hit = args.find((arg) => arg.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const HOST = (process.env.HOST || process.env.INSTABOX_URL || "https://8080-agqxoy6u363jxgfufg2onqxbm4.instabox.tech").replace(/\/$/, "");
const ONCE = args.includes("--once");
const INTERVAL = Math.max(30, Number(argValue("interval", "300")) || 300);
const TIMEOUT_MS = Math.max(3000, Number(argValue("timeout", "20000")) || 20000);

async function probe() {
  const started = Date.now();
  try {
    const response = await fetch(`${HOST}/?keepalive=1`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    const body = await response.text();
    const ms = Date.now() - started;
    if (body.includes("This URL is not published")) {
      return { state: "cold", ms, detail: "根路径返回 ‘This URL is not published.’ —— 沙箱已冷却，需重新部署" };
    }
    if (!response.ok) return { state: "down", ms, detail: `HTTP ${response.status}` };
    return { state: "alive", ms, detail: `HTTP ${response.status} / ${body.length}B` };
  } catch (error) {
    return { state: "down", ms: Date.now() - started, detail: String(error?.message || error) };
  }
}

function report(result) {
  const stamp = new Date().toISOString().slice(11, 19);
  const tag = result.state === "alive" ? "OK" : result.state === "cold" ? "COLD" : "DOWN";
  process.stdout.write(`[keepalive ${stamp}] ${tag} ${HOST} · ${result.ms}ms · ${result.detail}\n`);
  if (result.state === "cold") {
    process.stderr.write("[keepalive] 处理：重新部署一次即可唤醒 —— ALLOW_INSTABOX_DEPLOY=1 bash tools/deploy-instabox.sh\n");
  }
}

const first = await probe();
report(first);
if (ONCE) process.exit(first.state === "alive" ? 0 : first.state === "cold" ? 2 : 1);

// 长时间保活：周期性探活，冷却了就提示重新部署（本脚本不主动部署，避免意外覆盖线上）。
for (;;) {
  await new Promise((resolve) => setTimeout(resolve, INTERVAL * 1000));
  report(await probe());
}
