// 0.10.27 首屏打包：vendor + main 两个首屏包，地图数据改成选职业后的第三个懒包。
//
// 设计目标（不是通用打包器）：
// - 首屏只保留两个 JS 请求：main.js（游戏入口）与 vendor.js（跨包共享基础模块）；
// - maps.js 生成 100 张地图，放到 chunks/maps.js，选职业 / 读档时才 import；
// - 战斗规则已静态内联进入口，不再生成额外 chunk；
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
// 0.10.27：maps.js 不再进 vendor——它由 maps-store.js 动态 import，必须落到懒包。
const VENDOR_MODULES = new Set([
  "config.js",
  "geometry.js",
  // 0.10.27：地图仓库与纯函数同时被首屏和懒地图包引用，放 vendor 避免 Rollup
  // 抽出第三个首屏静态 chunk；maps.js 本体仍是动态懒包。
  "maps-store.js",
  "maps-core.js",
  // 0.10.28：首图种子单独成 chunks/start-map.js，不并入 vendor，首屏 3 包。
  "util.js",
  "logger.js",
  "assets.js",
  "audio.js",
  "keybinds.js",
  "runtime.js",
  "feedback.js",
  "combat-data.js",
  // 0.10.39：以下模块同时被 main 与懒绘制包引用，放 vendor 避免 Rollup 抽出额外首屏 chunk。
  // 绘制包只承担 canvas/DOM 绘制；共享规则与状态仍留在 vendor，避免重复实例。
  // 0.10.49：shop.js 只被商店面板/商店 UI 懒包使用，移出 vendor 首帧。
  "drops.js",
  "combat.js",
  "endgame.js"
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
      // 0.11.64：首屏预算见底（0.11.63 余 48B）。terser 从 2 趟压到 3 趟，并打开
      // toplevel 改名 + module 模式：跨 chunk 的 export 名仍由 terser 保留，只压内部符号。
      // 0.11.73：首屏只剩 47B，试过 unsafe(全家桶)/unsafe_comps/unsafe_math/unsafe_proto，
      // 单独只开 pure_getters 收益最大（-212B br，其余几项 0~-13B）且语义面最小：
      // 断言「读对象属性无副作用」——本项目状态都是普通对象字面量，没有 getter。
      // 改了这里必须重跑 test:unit（422 条覆盖战斗/经济/存档）与全量 UI。
      // 0.11.517：首屏余量预警（600B）后再腾挪一轮，两项零语义风险的压缩旋钮实测（当前源）：
      // ecma 2020（保留 ?./?? 现代写法，不降写）+ hoist_funs（函数声明提到作用域顶，省重复包装）。
      // 6 请求 .br 合计 76197B → 76089B（−108B），余量 803B → 911B。
      // 试过但在当前产物上更胖、已回退：hoist_vars（76096B）、quote_style 3（76140B）、
      // semicolons:false（76161B）——brotli 对语句重排敏感，后续勿凭直觉再加。
      // 契约见 tests/unit/terser-output-contract.test.mjs。
      // 0.11.568：首屏余量再次贴线后，审计全仓无 `this` / `.prototype` / 业务构造器依赖，
      // 打开 unsafe_arrows（只把不依赖 this/arguments 的普通 function 收成箭头函数）腾出约 200B br；
      // 若以后新增依赖动态 this / function.prototype 的代码，必须同步跑 terser-output-contract 单测。
      // inline:1 只内联最简单的调用点，避免多份调用展开后重复代码压胖 br（0.11.568 实测比默认 3 更小）。
      compress: { passes: 3, drop_debugger: true, pure_getters: true, hoist_funs: true, unsafe_arrows: true, inline: 1 },
      mangle: { toplevel: true },
      ecma: 2020,
      module: true,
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
    // 地图数据是唯一允许的第三个包；固定名便于测量与 SW 缓存键核对。
    if (chunk.name === "start-map") return "chunks/start-map.js";
    if (chunk.name === "maps") return "chunks/maps.js";
    // 0.10.39：绘制层按需 chunk，固定名便于 SW 预缓存和负例断言。
    if (chunk.name === "render") return "chunks/render.js";
    // 0.10.50：面板 chunk 固定名，失败重试时可用 import.meta.url + query 指向同一文件。
    if (chunk.name === "render-hud-panels") return "chunks/render-hud-panels.js";
    // 0.10.56：存档懒模块固定名，避免 hash 变化影响 main 的 br 体积与 SW 预缓存核对。
    if (chunk.name === "save-io") return "chunks/save-io.js";
    // 0.11.166：商店懒包也固定名。重试要靠「换 URL」绕开浏览器模块表的失败记录，
    // 而带 hash 的动态包名 rollup 无法改写模板字面量里的路径（会留下 404 的相对路径）。
    if (chunk.name === "shop-ui") return "chunks/shop-ui.js";
    // 0.11.572：虚拟摇杆懒包固定名并进 SW 预缓存，离线也能拖动摇杆。
    if (chunk.name === "joystick") return "chunks/joystick.js";
    // 0.10.67：多标签存档守卫在 boot 后加载，固定名便于 SW 缓存与回归定位。
    if (chunk.name === "save-sync") return "chunks/save-sync.js";
    // 0.11.32：三个职业包固定名并进 SW 预缓存。旧命名带内容 hash，首次会话在 SW
    // 接管前就加载了职业包，进不了缓存；之后离线重载会在职业包上 504，卡在兜底卡。
    if (["warrior", "mage", "taoist"].includes(chunk.name)) return `chunks/class-${chunk.name}.js`;
    return "chunks/[name]-[hash].js";
  },
  manualChunks(id) {
    if (VENDOR_PATHS.has(id)) return "vendor";
    // 0.10.28：首图种子单独成包，保证首屏 3 个 JS 请求且 maps 100 图仍懒加载。
    if (id.endsWith("/game/src/maps-seed.js")) return "start-map";
    return undefined;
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
    modules: Object.entries(item.modules).map(([id, meta]) => ({
      id: id.replace(`${GAME}/src/`, ""),
      renderedBytes: meta.renderedLength || 0
    }))
  }));
const main = chunks.find((item) => item.file === "main.js");
const vendor = chunks.find((item) => item.file === "vendor.js");
const combatPack = chunks.find((item) => item.file === "chunks/combat-pack.js");
const startMap = chunks.find((item) => item.file === "chunks/start-map.js");
const maps = chunks.find((item) => item.file === "chunks/maps.js");
const render = chunks.find((item) => item.file === "chunks/render.js");
if (!main || !vendor || !startMap) throw new Error("构建结果缺少 main.js / vendor.js / chunks/start-map.js");
if (!maps) throw new Error("构建结果缺少懒地图 chunks/maps.js");
if (!render) throw new Error("构建结果缺少懒绘制 chunks/render.js");
if (main.imports.length !== 2 || main.imports[0] !== "vendor.js" || main.imports[1] !== "chunks/start-map.js") {
  throw new Error(`main.js 静态依赖应为 vendor + start-map：${JSON.stringify(main.imports)}`);
}
if (vendor.imports.length !== 1 || vendor.imports[0] !== "chunks/start-map.js") {
  throw new Error(`vendor.js 应只依赖 chunks/start-map.js：${JSON.stringify(vendor.imports)}`);
}
if (startMap.imports.length !== 0) throw new Error(`chunks/start-map.js 不应再依赖其他 chunk：${JSON.stringify(startMap.imports)}`);
if (combatPack) throw new Error("战斗规则已内联到入口，不应再生成 chunks/combat-pack.js");
const mapsImporter = chunks.find((item) => item.dynamicImports.includes("chunks/maps.js"));
if (!mapsImporter) throw new Error("没有任何首屏包把 chunks/maps.js 声明为动态依赖");
if (main.imports.includes("chunks/maps.js") || vendor.imports.includes("chunks/maps.js") || startMap.imports.includes("chunks/maps.js")) {
  throw new Error("地图包不能成为首屏静态依赖");
}
if (
  main.imports.includes("chunks/render.js") ||
  vendor.imports.includes("chunks/render.js") ||
  startMap.imports.includes("chunks/render.js")
) {
  throw new Error("绘制包不能成为首屏静态依赖");
}
if (!main.dynamicImports.includes("chunks/render.js")) throw new Error("main.js 应动态加载 chunks/render.js");

const totalBytes = chunks.reduce((sum, item) => sum + item.bytes, 0);
const report = {
  version: VERSION,
  generatedAt: new Date().toISOString(),
  // 0.10.44：菜单先行。HTML 内联 bootstrap 先出职业卡，三包在菜单可见后异步预载、
  // 点击职业时 import；因此“首屏菜单”0 个外部 JS 请求，开局仍是这 3 个请求。
  firstScreen: {
    mode: "menu-first",
    requests: 0,
    files: [],
    bytes: 0,
    note: "职业卡与 bootstrap 已内联；三包在菜单可见后异步预载"
  },
  entry: {
    requests: 3,
    files: [main, vendor, startMap].map(({ file, bytes }) => ({ file, bytes })),
    bytes: main.bytes + vendor.bytes + startMap.bytes,
    when: "点击职业后，三包并行"
  },
  lazy: {
    requests: 2,
    files: [maps, render].map(({ file, bytes }) => ({ file, bytes })),
    bytes: maps.bytes + render.bytes,
    when: "选职业 / 读档后（绘制层优先，地图包随后）"
  },
  chunks,
  totalBytes,
  warnings
};
mkdirSync(resolve(ROOT, "dist"), { recursive: true });
writeFileSync(resolve(ROOT, `dist/bundle-report-${VERSION}.json`), `${JSON.stringify(report, null, 2)}\n`);
console.log(
  `[bundle] ${VERSION} 菜单先行：首屏 0 JS 请求；开局 3 请求 main ${(main.bytes / 1024).toFixed(1)}KB + vendor ${(
    vendor.bytes / 1024
  ).toFixed(
    1
  )}KB + start-map ${(startMap.bytes / 1024).toFixed(1)}KB；懒地图 ${(maps.bytes / 1024).toFixed(1)}KB（选职业后加载）；战斗规则已内联`
);
if (warnings.length) {
  console.error("[bundle] 非循环依赖警告：");
  for (const warning of warnings) console.error(`- ${warning}`);
  process.exitCode = 1;
}
