#!/usr/bin/env node
// PRELOAD ORDER 对照：读取 second-gate 的 before/after JSON，输出统一结论行。
// 只做离线汇总，不启动浏览器；需要实测数据时先分别跑 second-gate。
import fs from "node:fs";

const args = process.argv.slice(2);
const readArg = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : null;
};

const beforePath = readArg("--before");
const afterPath = readArg("--after");
if (!beforePath || !afterPath) {
  console.error("用法: node tools/preload-order.mjs --before <before.json> --after <after.json>");
  process.exit(1);
}

const readReport = (path) => {
  const data = JSON.parse(fs.readFileSync(path, "utf8"));
  if (!data.result) throw new Error(`${path} 缺少 result 字段`);
  return data.result;
};

const before = readReport(beforePath);
const after = readReport(afterPath);
const num = (v) => (Number.isFinite(Number(v)) ? Math.round(Number(v)) : 0);
const delta = num(after.menuAt) - num(before.menuAt);

// main-req-at 取基线；menu-at 取基线；first-screen delta 用菜单可见时刻差（正数=after 更慢）。
console.log(
  `PRELOAD ORDER | main-req-at ${num(before.mainRequestAt)} | menu-at ${num(before.menuAt)} | ` +
    `click-load before/after ${num(before.clickLoadMs)}/${num(after.clickLoadMs)} | ` +
    `first-screen delta ${delta >= 0 ? "+" : ""}${delta}`
);
