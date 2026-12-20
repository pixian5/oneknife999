// 素材体积报告（0.11.67 起只报告、不拦截）。
// 用户要求删除 60MB 总量 / 450KB 地图 / 500KB 单图三个上限：素材加不加由人拍板，
// 脚本不再让构建失败，只把总量、文件数、最大文件打出来，方便看包体走势。
// 保留 0 字节检查——那是文件损坏，不是体积限制。
// 用法：node tools/asset-budget.mjs
import { readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, relative, resolve } from "node:path";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const ASSETS = join(ROOT, "game", "assets");
const MB = 1024 * 1024;
const KB = 1024;

function walk(dir, result = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    // 跳过 Finder 的 .DS_Store 与本地抠图报告：它们不是运行包素材，不应计入总量。
    if (entry.name.startsWith(".") || entry.name === "_cutout_report.json") continue;
    // 0.10.24：预压缩侧车是传输产物，不是美术素材，不能计入文件统计。
    if (entry.name.endsWith(".br") || entry.name.endsWith(".gz")) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(path, result);
    } else if (entry.isFile()) {
      result.push(path);
    }
  }
  return result;
}

const files = walk(ASSETS).map((path) => ({ path, size: statSync(path).size }));
const totalBytes = files.reduce((sum, file) => sum + file.size, 0);
const totalMB = totalBytes / MB;
const largest = [...files].sort((a, b) => b.size - a.size).slice(0, 5);
const errors = [];

for (const file of files) {
  const name = relative(ASSETS, file.path).replaceAll("\\", "/");
  if (name === "_cutout_report.json") continue;
  if (file.size === 0) errors.push(`${name} 是 0 字节文件`);
}

console.log(`素材体积：${totalMB.toFixed(1)}MB / ${files.length} 个文件（0.11.67 起不设上限）`);
console.log("最大 5 个文件：");
for (const file of largest) console.log(`- ${relative(ASSETS, file.path)} ${(file.size / KB).toFixed(0)}KB`);

if (errors.length) {
  console.error("\n素材检查失败：");
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}
console.log("素材检查通过（体积只报告，不拦截）");
