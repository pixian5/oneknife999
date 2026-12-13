// 0.11.65 图标契约：目标状态条里的「灼烧」「麻痹」必须有专属图标。
// 背景：0.8.75 起灼烧一直借用火球弹道图 fx-skill-fireball.webp，0.10.92 起麻痹直接复用眩晕的
// status-stun.webp —— 两个不同状态在 32px 图标里长得一样，玩家分不清是燃烧还是硬控。
// 本契约钉住三件事：① 引用指向专属文件；② 文件真实存在且非空；③ 状态条内不出现重复图标。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";

const html = readFileSync(new URL("../../game/index.html", import.meta.url), "utf8");
const assetPath = (name) => new URL(`../../game/assets/${name}`, import.meta.url);

function statusBlock(id) {
  const start = html.indexOf(`id="${id}"`);
  assert.ok(start > -1, `index.html 缺少 ${id}`);
  return html.slice(start, html.indexOf("</span>", start));
}

const EXPECTED = [
  ["statusBurn", "灼烧", "status-burn.webp", "fx-skill-fireball.webp"],
  ["statusParalysis", "麻痹", "status-paralysis.webp", "status-stun.webp"]
];

test("灼烧与麻痹引用各自专属图标，且不再借用别的状态图", () => {
  for (const [id, label, expected, forbidden] of EXPECTED) {
    const block = statusBlock(id);
    const src = block.match(/data-status-src="([^"]+)"/)?.[1];
    assert.equal(src, `assets/${expected}`, `${label} 的图标应为 assets/${expected}，实际是 ${src}`);
    assert.ok(!block.includes(forbidden), `${label} 不应再引用 ${forbidden}`);
  }
});

test("两张新图标文件存在且体积正常", () => {
  for (const [, label, file] of EXPECTED) {
    const stat = statSync(assetPath(file), { throwIfNoEntry: false });
    assert.ok(stat, `缺少素材 ${file}`);
    assert.ok(stat.size > 8 * 1024, `${label} 图标 ${file} 只有 ${stat.size}B，疑似占位或损坏`);
  }
});

test("状态条内所有图标互不重复", () => {
  // 玩家条 4 个 + 目标条 3 个；同一张图出现两次说明又有状态借图。
  const all = [...html.matchAll(/data-status-src="assets\/([^"]+)"/g)].map((match) => match[1]);
  assert.equal(new Set(all).size, all.length, `状态条存在重复图标：${all.join(" / ")}`);
});
