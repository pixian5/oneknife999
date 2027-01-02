// 0.11.517 首屏压缩旋钮契约：
// 首屏 6 请求 .br 合计逼近门限（76089B / 77000B，余量 911B），靠的是 build-bundles 里两条
// 零语义风险的 terser 选项：ecma 2020 + hoist_funs。此前实测更胖、已回退的旋钮
// （hoist_vars / quote_style / semicolons:false）也在这里钉死，避免下次又凭直觉打开。
// 另加一条运行等价冒烟：用同一组选项压一段含可选链/空值合并/闭包提升的代码，行为必须一致。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { minify } from "terser";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const SOURCE = readFileSync(join(ROOT, "tools", "build-bundles.mjs"), "utf8")
  .split("\n")
  .filter((line) => !line.trimStart().startsWith("//"))
  .join("\n");

// 与 tools/build-bundles.mjs 保持同一组参数；改那里必须同步改这里。
const TERSER_OPTIONS = {
  compress: { passes: 3, drop_debugger: true, pure_getters: true, hoist_funs: true },
  mangle: { toplevel: true },
  ecma: 2020,
  module: true,
  format: { comments: false }
};

test("首屏压缩旋钮：build-bundles 必须保留 ecma 2020 + hoist_funs，且不启用已回退旋钮", () => {
  assert.match(SOURCE, /hoist_funs:\s*true/);
  assert.match(SOURCE, /ecma:\s*2020/);
  assert.match(SOURCE, /pure_getters:\s*true/);
  assert.match(SOURCE, /passes:\s*3/);
  assert.match(SOURCE, /mangle:\s*\{\s*toplevel:\s*true\s*\}/);
  assert.doesNotMatch(SOURCE, /hoist_vars:\s*true/);
  assert.doesNotMatch(SOURCE, /quote_style:\s*\d/);
  assert.doesNotMatch(SOURCE, /semicolons:\s*false/);
});

test("首屏压缩旋钮：同组选项压缩后行为与源码一致", async () => {
  const code = `
    globalThis.__knife = (o, x) => {
      let y = o?.a?.b ?? 9;
      let z = x ?? 4;
      function twice(v) { return v * 2; }
      return [y, twice(z), o?.missing ?? "fallback"];
    };
  `;
  const out = await minify(code, TERSER_OPTIONS);
  const run = (src) => {
    const box = {};
    new Function("globalThis", src)(box);
    return JSON.stringify([box.__knife({ a: { b: 3 } }, 5), box.__knife(null, null), box.__knife({ a: { b: 0 } }, 0)]);
  };
  assert.equal(run(out.code), run(code));
  assert.equal(
    run(out.code),
    JSON.stringify([
      [3, 10, "fallback"],
      [9, 8, "fallback"],
      [0, 0, "fallback"]
    ])
  );
});
