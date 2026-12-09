// 0.10.44 首屏字节审计：把“菜单可交互”和“点击后开局三包”分开记账。
// 目的：防止再把 main/vendor/start-map 写回 HTML 的静态 modulepreload，
// 也防止内联 bootstrap 悄悄超过 8KB。
import { readFileSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = resolve(new URL("..", import.meta.url).pathname);
const GAME = resolve(ROOT, "game");
const VERSION = readFileSync(resolve(ROOT, "VERSION"), "utf8").trim();
const LIMIT_INLINE = 8192;
const ENTRY_FILES = ["main.js", "vendor.js", "chunks/start-map.js"];

function size(path) {
  const raw = statSync(path).size;
  let br = 0;
  let gz = 0;
  try {
    br = statSync(`${path}.br`).size;
  } catch {}
  try {
    gz = statSync(`${path}.gz`).size;
  } catch {}
  return { file: path.replace(`${GAME}/`, ""), raw, br, gz };
}

const indexHtml = readFileSync(resolve(GAME, "index.html"), "utf8");
const inlineScripts = [...indexHtml.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
const inlineBytes = inlineScripts.reduce((sum, code) => sum + Buffer.byteLength(code), 0);
if (inlineBytes > LIMIT_INLINE) throw new Error(`内联 bootstrap ${inlineBytes}B > ${LIMIT_INLINE}B`);
if (/<script[^>]+type=["']module["'][^>]+src=/.test(indexHtml)) throw new Error("index.html 仍有静态 module 入口，会阻塞菜单");
if (/<link[^>]+rel=["']modulepreload["']/.test(indexHtml)) throw new Error("index.html 仍有静态 modulepreload，首屏不再只剩内联 bootstrap");

const menu = size(resolve(GAME, "index.html"));
const entry = ENTRY_FILES.map((f) => size(resolve(GAME, f)));
const entryRaw = entry.reduce((s, x) => s + x.raw, 0);
const entryBr = entry.reduce((s, x) => s + x.br, 0);
const report = {
  version: VERSION,
  mode: "menu-first",
  inlineBootstrap: { bytes: inlineBytes, limit: LIMIT_INLINE, scripts: inlineScripts.length },
  menu: { requestsJs: 0, bytesRaw: menu.raw, bytesBr: menu.br, bytesGzip: menu.gz },
  entry: { requests: 3, files: entry, bytesRaw: entryRaw, bytesBr: entryBr, when: "点击职业后，三包并行" },
  totalToPlayable: { bytesRaw: menu.raw + entryRaw, bytesBr: menu.br + entryBr, requests: 3 }
};
mkdirSync(resolve(ROOT, "dist"), { recursive: true });
writeFileSync(resolve(ROOT, `dist/boot-bytes-${VERSION}.json`), `${JSON.stringify(report, null, 2)}\n`);
console.log(
  `[boot-bytes] 菜单 ${menu.br}B br / 0 JS 请求；内联 ${inlineBytes}B；` +
    `开局三包 ${entryBr}B br / 3 请求（main ${entry[0].br}B + vendor ${entry[1].br}B + start ${entry[2].br}B）`
);
