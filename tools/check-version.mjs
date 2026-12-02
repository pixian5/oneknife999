// 版本一致性检查：VERSION / package / 应用内版本 / PWA 缓存版本 / Service Worker 壳清单。
// 用法：node tools/check-version.mjs
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(process.cwd());
const errors = [];
const read = (path) => readFileSync(join(ROOT, path), "utf8");

const version = read("VERSION").trim();
const packageJson = JSON.parse(read("package.json"));
const packageLock = JSON.parse(read("package-lock.json"));
const mainJs = read("game/src/main.js");
const swJs = read("game/sw.js");
const indexHtml = read("game/index.html");

const expect = (label, actual) => {
  if (actual !== version) errors.push(`${label} = ${JSON.stringify(actual)}，应为 ${version}`);
};

expect("package.json version", packageJson.version);
expect("package-lock.json version", packageLock.version);
expect('package-lock.json packages[""].version', packageLock.packages?.[""]?.version);

const appVersion = mainJs.match(/CURRENT_APP_VERSION\s*=\s*["']([^"']+)["']/)?.[1];
expect("game/src/main.js CURRENT_APP_VERSION", appVersion);

const cacheVersion = swJs.match(/CACHE_VERSION\s*=\s*["']oneknife999-v([^"']+)["']/)?.[1];
expect("game/sw.js CACHE_VERSION", cacheVersion);

// 0.10.24：战斗规则改成按需 chunk，主菜单不请求、也不进 SW 预缓存；
// 这三个模块允许不在 SHELL 里，但文件必须存在（缺失会在选职业时 404）。
const LAZY_MODULES = new Set(["monster-abilities.js", "elite.js", "threat.js"]);

// Service Worker 的 SHELL 必须覆盖 game/src 下全部顶层 ES 模块，否则离线启动会缺模块。
const shellBlock = swJs.match(/const SHELL\s*=\s*\[([\s\S]*?)\];/)?.[1];
if (!shellBlock) {
  errors.push("game/sw.js 未找到 const SHELL 数组");
} else {
  const shellModules = [...shellBlock.matchAll(/["']\.\/src\/([^"']+\.js)["']/g)].map((match) => match[1]);
  const sourceModules = readdirSync(join(ROOT, "game/src")).filter((name) => name.endsWith(".js"));
  const shellSet = new Set(shellModules);
  const sourceSet = new Set(sourceModules);

  for (const name of sourceModules) {
    if (!shellSet.has(name) && !LAZY_MODULES.has(name)) errors.push(`game/sw.js SHELL 缺少 ./src/${name}`);
  }
  for (const name of shellModules) {
    if (!sourceSet.has(name)) errors.push(`game/sw.js SHELL 多出 ./src/${name}，源文件不存在`);
    if (!existsSync(join(ROOT, "game/src", name))) errors.push(`game/sw.js SHELL 引用的 ./src/${name} 不存在`);
  }

  // 0.10.25：首屏 modulepreload 必须完整覆盖同步模块图，避免退回「main.js 解析后才发现 import」的瀑布；
  // 同时禁止预载按需 prompt chunk，否则主菜单会重新多下战斗规则。
  const preloads = [...indexHtml.matchAll(/<link\s+rel="modulepreload"\s+href="src\/([^"]+\.js)"/g)].map((m) => m[1]);
  const preloadSet = new Set(preloads);
  for (const name of sourceModules) {
    if (LAZY_MODULES.has(name)) {
      if (preloadSet.has(name)) errors.push(`game/index.html 不应 modulepreload 按需模块 ${name}`);
    } else if (!preloadSet.has(name)) {
      errors.push(`game/index.html 缺少 modulepreload src/${name}`);
    }
  }
  for (const name of preloadSet) {
    if (!sourceSet.has(name)) errors.push(`game/index.html modulepreload 多出 src/${name}，源文件不存在`);
  }
}

if (errors.length) {
  console.error("版本一致性检查失败：");
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log(`版本一致性通过：${version}（应用、PWA 缓存与 SHELL 清单一致）`);
