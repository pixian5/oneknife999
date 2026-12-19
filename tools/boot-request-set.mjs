// 首屏 6 请求的唯一集合定义（0.11.90：monster-data 移出首屏）：
// main + vendor + start-map + warrior + render + render-hud。
// monster-data.js 只被 render.js 的悬停 tooltip 与懒包 maps.js 引用，首帧不需要，
// 0.11.90 起改为动态 import，交给构建产出的 chunks/monster-data-*.js 按需加载。
// 硬约束：任何“首屏优化”的净收益都必须用这 7 个文件一起算；
// 只报单文件增减时只能用于定位，不能下“首屏变快/变轻”的结论。
//
// 注意：render-hud-panels 是首帧后懒加载的面板 chunk，不属于这 7 个请求。
import { readdirSync, statSync } from "node:fs";
import { resolve } from "node:path";

export const BOOT_REQUEST_KEYS = Object.freeze(["main", "vendor", "start-map", "warrior", "render", "render-hud"]);

export const BOOT_REQUEST_COUNT = BOOT_REQUEST_KEYS.length;

// exact 用于固定文件名；glob 用于带 hash 的 chunk，必须恰好匹配一个文件。
export const BOOT_REQUEST_SPECS = Object.freeze([
  { key: "main", file: "main.js.br" },
  { key: "vendor", file: "vendor.js.br" },
  { key: "start-map", file: "chunks/start-map.js.br" },
  { key: "warrior", file: "chunks/class-warrior.js.br" },
  { key: "render", file: "chunks/render.js.br" },
  { key: "render-hud", dir: "chunks", pattern: /^render-hud-(?!panels).+\.js\.br$/ }
]);

// 解析一个构建根目录的 7 个 .br 侧车；缺文件、重复匹配或数量不对都直接抛错。
export function resolveBootRequestFiles(gameDir) {
  const root = resolve(gameDir);
  const files = [];

  for (const spec of BOOT_REQUEST_SPECS) {
    let rel;
    if (spec.file) {
      rel = spec.file;
    } else {
      const dir = resolve(root, spec.dir);
      const matches = readdirSync(dir)
        .filter((name) => spec.pattern.test(name))
        .sort();
      if (matches.length !== 1) {
        throw new Error(
          `[boot-request-set] ${spec.key} 在 ${dir} 匹配到 ${matches.length} 个文件，期望 1 个：${matches.join(", ") || "无"}`
        );
      }
      rel = `${spec.dir}/${matches[0]}`;
    }

    let stat;
    try {
      stat = statSync(resolve(root, rel));
    } catch (error) {
      throw new Error(`[boot-request-set] 缺少 ${spec.key} 的 .br 文件：${rel}（${error.code || error.message}）`);
    }
    files.push({ key: spec.key, file: rel, path: resolve(root, rel), size: stat.size });
  }

  assertBootRequestSet(files);
  return files;
}

// 校验顺序、数量和文件唯一性，避免调用方只拿到 6 个文件还算“首屏净变化”。
export function assertBootRequestSet(files) {
  if (!Array.isArray(files) || files.length !== BOOT_REQUEST_COUNT) {
    throw new Error(`[boot-request-set] 首屏请求必须是 ${BOOT_REQUEST_COUNT} 个，实际 ${files?.length ?? 0} 个`);
  }
  const keys = files.map((file) => file.key);
  if (keys.join("|") !== BOOT_REQUEST_KEYS.join("|")) {
    throw new Error(`[boot-request-set] 请求 key 顺序不一致：${keys.join(",")}`);
  }
  const paths = files.map((file) => file.file);
  if (new Set(paths).size !== paths.length) {
    throw new Error(`[boot-request-set] 首屏请求文件重复：${paths.join(",")}`);
  }
}

export function sumBootRequestBytes(files) {
  assertBootRequestSet(files);
  return files.reduce((sum, file) => sum + file.size, 0);
}
