// 0.10.26 首屏打包：把 20 个同步 ES 模块收成 vendor + main 两个包。
//
// 设计目标（不是通用打包器）：
// - 只保留两个首屏 JS 请求：main.js（游戏入口）与 vendor.js（跨包共享基础模块）；
// - 战斗规则仍按需加载，但三个源模块合并成一个 chunks/combat-pack.js，减少选职业时的 RTT；
// - CSS 不参与打包（站点只有 game.css 一个样式文件），避免引入额外构建链。
//
// 产物是仓库内可审查的普通 ESM 文件，提交后 CI/APK/静态服务都直接使用。
import { rollup } from "rollup";
import terser from "@rollup/plugin-terser";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = resolve(new URL("..", import.meta.url).pathname);
const GAME = resolve(ROOT, "game");
const VERSION = readFileSync(resolve(ROOT, "VERSION"), "utf8").trim();

// vendor 只放「入口与按需包都会用到」的基础模块；入口业务代码留在 main.js。
// combat-data 必须放 vendor：它同时被入口和战斗懒包引用，若留在入口会被 Rollup
// 抽成第三个静态共享 chunk，首屏就退回 3 个请求。
const VENDOR_MODULES = new Set([
  "config.js",
  "maps.js",
  "geometry.js",
  "util.js",
  "logger.js",
  "assets.js",
  "audio.js",
  "keybinds.js",
  "runtime.js",
  "feedback.js",
  "combat-data.js"
]);
const VENDOR_PATHS = new Set([...VENDOR_MODULES].map((name) => resolve(GAME, "src", name)));

function cleanOldBundles() {
  // 只删构建产物，绝不碰 src/ 源文件与素材。
  for (const name of ["main.js", "main.js.br", "main.js.gz", "vendor.js", "vendor.js.br", "vendor.js.gz"]) {
    rmSync(resolve(GAME, name), { force: true });
  }
  rmSync(resolve(GAME, "chunks"), { recursive: true, force: true });
}

const warnings = [];
const bundle = await rollup({
  input: resolve(GAME, "src/main.js"),
  plugins: [
    terser({
      compress: { passes: 2, drop_debugger: true },
      mangle: true,
      format: { comments: false }
    })
  ],
  onwarn(warning) {
    // 现有代码有大量运行时循环引用，Rollup 会逐条提示；只保留真正需要处理的警告。
    if (warning.code === "CIRCULAR_DEPENDENCY") return;
    warnings.push(`${warning.code}: ${warning.message}`);
  }
});

cleanOldBundles();
mkdirSync(resolve(GAME, "chunks"), { recursive: true });

const { output } = await bundle.write({
  dir: GAME,
  format: "esm",
  entryFileNames: "main.js",
  chunkFileNames: (chunk) => {
    if (chunk.name === "vendor") return "vendor.js";
    // 固定名便于 SW 预缓存与离线选职业；该包只有战斗规则，版本更新由 CACHE_VERSION 处理。
    if (chunk.name === "combat-pack") return "chunks/combat-pack.js";
    return "chunks/[name]-[hash].js";
  },
  manualChunks(id) {
    return VENDOR_PATHS.has(id) ? "vendor" : undefined;
  }
});
await bundle.close();

const chunks = output
  .filter((item) => item.type === "chunk")
  .map((item) => ({
    file: item.fileName,
    bytes: Buffer.byteLength(item.code),
    isEntry: item.isEntry,
    isDynamicEntry: item.isDynamicEntry,
    imports: item.imports,
    dynamicImports: item.dynamicImports,
    modules: Object.keys(item.modules).map((id) => id.replace(`${GAME}/src/`, ""))
  }));
const main = chunks.find((item) => item.file === "main.js");
const vendor = chunks.find((item) => item.file === "vendor.js");
const combatPack = chunks.find((item) => item.file === "chunks/combat-pack.js");
if (!main || !vendor) throw new Error("构建结果缺少 main.js 或 vendor.js");
if (main.imports.length !== 1 || main.imports[0] !== "vendor.js") {
  throw new Error(`首屏静态依赖不是单一 vendor.js：${JSON.stringify(main.imports)}`);
}
if (vendor.imports.length !== 0) throw new Error(`vendor.js 不应再依赖其他 chunk：${JSON.stringify(vendor.imports)}`);
if (combatPack) throw new Error("战斗规则已内联到入口，不应再生成 chunks/combat-pack.js");

const totalBytes = chunks.reduce((sum, item) => sum + item.bytes, 0);
const report = {
  version: VERSION,
  generatedAt: new Date().toISOString(),
  firstScreen: {
    requests: 2,
    files: [main, vendor].map(({ file, bytes }) => ({ file, bytes })),
    bytes: main.bytes + vendor.bytes
  },
  lazy: null,
  chunks,
  totalBytes,
  warnings
};
mkdirSync(resolve(ROOT, "dist"), { recursive: true });
writeFileSync(resolve(ROOT, `dist/bundle-report-${VERSION}.json`), `${JSON.stringify(report, null, 2)}\n`);
console.log(
  `[bundle] ${VERSION} 首屏 2 请求：main ${(main.bytes / 1024).toFixed(1)}KB + vendor ${(vendor.bytes / 1024).toFixed(
    1
  )}KB；战斗规则已内联（无额外懒包）`
);
if (warnings.length) {
  console.error("[bundle] 非循环依赖警告：");
  for (const warning of warnings) console.error(`- ${warning}`);
  process.exitCode = 1;
}
