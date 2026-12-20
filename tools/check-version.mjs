// 版本一致性检查：VERSION / package / 应用内版本 / PWA 缓存 / 首屏 bundle / SW 壳清单。
// 用法：node tools/check-version.mjs
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, resolve } from "node:path";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const errors = [];
const read = (path) => readFileSync(join(ROOT, path), "utf8");

const version = read("VERSION").trim();
const packageJson = JSON.parse(read("package.json"));
const packageLock = JSON.parse(read("package-lock.json"));
const mainJs = read("game/src/main.js");
const bundleMain = read("game/main.js");
const bundleVendor = read("game/vendor.js");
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
if (!bundleMain.includes(version)) errors.push(`game/main.js 未包含版本号 ${version}，bundle 可能是旧产物`);

const cacheVersion = swJs.match(/CACHE_VERSION\s*=\s*["']oneknife999-v([^"']+)["']/)?.[1];
expect("game/sw.js CACHE_VERSION", cacheVersion);

// 0.10.26：首屏固定为 main.js + vendor.js 两个 bundle；战斗规则内联进入口。
const FIRST_SCREEN_BUNDLES = new Set(["./main.js", "./vendor.js", "./chunks/start-map.js"]);
const shellBlock = swJs.match(/const SHELL\s*=\s*\[([\s\S]*?)\];/)?.[1];
if (!shellBlock) {
  errors.push("game/sw.js 未找到 const SHELL 数组");
} else {
  const shellEntries = [...shellBlock.matchAll(/["'](\.\/[^"']*)["']/g)].map((match) => match[1]);
  const shellSet = new Set(shellEntries);
  const CLASS_BUNDLES = new Set(["./chunks/class-warrior.js", "./chunks/class-mage.js", "./chunks/class-taoist.js"]);
  for (const required of [
    "./",
    "./index.html",
    "./game-deferred.css",
    "./manifest.webmanifest",
    ...FIRST_SCREEN_BUNDLES,
    ...CLASS_BUNDLES
  ]) {
    if (!shellSet.has(required)) errors.push(`game/sw.js SHELL 缺少 ${required}`);
  }
  for (const entry of shellSet) {
    if (entry.startsWith("./src/")) errors.push(`game/sw.js SHELL 不应再缓存源码模块 ${entry}`);
  }
}

// 0.10.44：菜单先行。HTML 不得再静态引用 main/vendor/start-map；
// 三包由内联 bootstrap 在菜单可见后异步预载、点击职业时 import，保持总请求数 3。
const modulePreloads = [...indexHtml.matchAll(/<link\s+rel="modulepreload"\s+href="([^"]+)"/g)].map((match) => match[1]);
if (modulePreloads.length !== 0) {
  errors.push(`game/index.html 不应有静态 modulepreload（0.10.44 菜单先行），实际 ${JSON.stringify(modulePreloads)}`);
}
const moduleScripts = [...indexHtml.matchAll(/<script\s+type="module"\s+src="([^"]+)"/g)].map((match) => match[1]);
if (moduleScripts.length !== 0) {
  errors.push(`game/index.html 不应有静态 module script（0.10.44 菜单先行），实际 ${JSON.stringify(moduleScripts)}`);
}
if (!/files\s*=\s*\["main\.js",\s*"vendor\.js",\s*"chunks\/start-map\.js"\]/.test(indexHtml)) {
  errors.push("game/index.html 内联 bootstrap 缺少三包并行预载清单");
}
if (!/import\("\.\/main\.js"\)/.test(indexHtml)) errors.push('game/index.html 内联 bootstrap 缺少 import("./main.js")');
const inlineJsBytes = [...indexHtml.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].reduce(
  (sum, match) => sum + Buffer.byteLength(match[1]),
  0
);
if (inlineJsBytes > 8192) errors.push(`内联 bootstrap ${inlineJsBytes}B 超过 8KB`);
if (/chunks\/maps\.js/.test(indexHtml)) errors.push("game/index.html 不应预载 chunks/maps.js，地图必须懒加载");
// 0.10.38：首屏只内联关键 CSS，非首屏样式由 main.js 首帧后加载 game-deferred.css。
const stylesheets = [...indexHtml.matchAll(/<link\s+rel="stylesheet"\s+href="([^"]+)"/g)].map((match) => match[1]);
if (stylesheets.length !== 0) {
  errors.push(`game/index.html 不应再有外部 stylesheet（0.10.37 起内联），实际 ${JSON.stringify(stylesheets)}`);
}
if (!/<style id="gameCss">/.test(indexHtml)) errors.push('game/index.html 缺少 <style id="gameCss"> 内联样式');
if (!existsSync(join(ROOT, "game/game-deferred.css"))) errors.push("game/game-deferred.css 不存在，请先 npm run build");
if (/["']src\/[^"']+\.js["']/.test(indexHtml)) errors.push("game/index.html 仍直接引用 src/*.js");

for (const file of ["game/main.js", "game/vendor.js"]) {
  if (!existsSync(join(ROOT, file))) errors.push(`${file} 不存在，请先 npm run build`);
}

if (!/from\s*["']\.\/vendor\.js["']/.test(bundleMain)) errors.push("game/main.js 没有 vendor.js 静态依赖");
if (!/from\s*["']\.\/chunks\/start-map\.js["']/.test(bundleMain) && !/from\s*["']\.\/chunks\/start-map\.js["']/.test(bundleVendor))
  errors.push("首屏 bundle 没有 chunks/start-map.js 静态依赖");
if (/from\s*["']\.\/src\//.test(bundleMain) || /from\s*["']\.\/src\//.test(bundleVendor)) {
  errors.push("bundle 仍引用 src/ 源文件，首屏会退回多请求");
}
if (!bundleVendor.includes("boot:first-js")) errors.push("game/vendor.js 缺少 boot:first-js 标记");

// 源文件比 bundle 新 → 产物过期。CI 会先 npm run build，本地忘记构建会在这里被拦下。
const sourceFiles = [
  ...readdirSync(join(ROOT, "game/src"))
    .filter((name) => name.endsWith(".js"))
    .map((name) => join(ROOT, "game/src", name)),
  join(ROOT, "game/index.html"),
  join(ROOT, "game/game.css")
];
const newestSource = Math.max(...sourceFiles.map((file) => statSync(file).mtimeMs));
const bundleMtime = Math.min(statSync(join(ROOT, "game/main.js")).mtimeMs, statSync(join(ROOT, "game/vendor.js")).mtimeMs);
if (bundleMtime + 1000 < newestSource) errors.push("game/main.js 或 vendor.js 比源文件旧，请先 npm run build");

if (errors.length) {
  console.error("版本一致性检查失败：");
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log(`版本一致性通过：${version}（应用、PWA 缓存、三包首屏与 SHELL 清单一致）`);
