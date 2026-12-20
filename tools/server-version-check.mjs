// 0.11.125：复用 4174 上「已有的服务」前，先确认它服务的是本仓库当前版本。
//
// 起因：ui-suite 的 ensureServer() 只要 `/` 返回 ok 就直接复用，不看是谁。
// 残留的旧服务（跑的是几天前的 dist、或者另一个 checkout 的 game/）同样返回 200，
// 于是整批 UI 用例跑的是一个和本地源码无关的站点——结果要么莫名失败、要么假通过。
// 这里只做一件事：读服务端的 `/asset-packs.json` 的 `version` 字段，与本地 `VERSION` 比一比。
// 注意静态服务的根是 `game/`（`tools/serve_static.py [port] [root]`），仓库根的 `VERSION` 文件并不对外，
// `/VERSION` 会 404；`game/asset-packs.json` 才每次 release:bump 同步、且在首屏请求链路里。
export async function readServerVersion({ baseUrl, timeoutMs = 1500 } = {}) {
  try {
    const res = await fetch(new URL("asset-packs.json", baseUrl), { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return { status: "unknown", serveVersion: "", reason: `HTTP ${res.status}` };
    const body = await res.json();
    const text = String(body?.version || "").trim();
    if (!text) return { status: "unknown", serveVersion: "", reason: "asset-packs.json 缺少 version" };
    return { status: "ok", serveVersion: text };
  } catch (error) {
    return { status: "unknown", serveVersion: "", reason: error?.message || String(error) };
  }
}

// 纯判定：方便单测覆盖，不碰网络。
export function judgeServerVersion({ localVersion, serveVersion, readStatus = "ok" }) {
  if (readStatus !== "ok" || !serveVersion) return { status: "unknown", message: "" };
  if (!localVersion) return { status: "unknown", message: "" };
  if (serveVersion === localVersion) return { status: "match", message: "" };
  return {
    status: "mismatch",
    message:
      `4174 上已有服务，但它服务的是 ${serveVersion}，本地是 ${localVersion}。` +
      `可能是旧进程或另一个 checkout，跑出来的结果不可信；建议先停掉旧服务（按 PID，别用 pkill -f "tools/serve"，会误杀自己）再重跑。`
  };
}

// 组合入口：读 + 判。任何读取失败都按 unknown 处理（不阻断，只说明「没法确认」）。
export async function checkServerVersion({ baseUrl, localVersion, timeoutMs } = {}) {
  const read = await readServerVersion({ baseUrl, timeoutMs });
  const judged = judgeServerVersion({ localVersion, serveVersion: read.serveVersion, readStatus: read.status });
  return { ...judged, serveVersion: read.serveVersion, reason: read.reason || "" };
}
