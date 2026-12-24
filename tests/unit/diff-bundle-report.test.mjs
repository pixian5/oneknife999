// 0.11.281：构建报告对比工具的口径契约。
// 它的价值在于「源码侧 chunk 级差 + 首屏 br 差」一次看清，所以测试必须钉住：
// ① hash 后缀归一（同名 chunk 不能因为 hash 变化被当成新增）；② 新增/移除判定；
// ③ 没 modules 明细时退回 chunk 文件字节；④ 输出稳定排序（同一份数据两次跑必须逐字相同）。
import test from "node:test";
import assert from "node:assert/strict";
import { chunkKey, diffReports, bootBr, formatDiff } from "../../tools/diff-bundle-report.mjs";

test("chunkKey：去掉目录与 8 位 hash 后缀", () => {
  assert.equal(chunkKey("main.js"), "main");
  assert.equal(chunkKey("chunks/chapter-end-DviLZcim.js"), "chapter-end");
  assert.equal(chunkKey("chunks/death-cause-DhSMjpgj.js"), "death-cause");
  assert.equal(chunkKey("chunks/abyss-pace-Bt2xJ2hP.js"), "abyss-pace");
  // 没有 hash 的懒包也要能归一
  assert.equal(chunkKey("chunks/render.js"), "render");
});

test("diffReports：hash 变化不算新增，同 chunk 取 modules 合计", () => {
  const oldReport = {
    chunks: [
      { file: "main.js", modules: [{ renderedBytes: 900 }, { renderedBytes: 100 }] },
      { file: "chunks/chapter-end-AAAAAAAA.js", modules: [{ renderedBytes: 500 }] }
    ]
  };
  const newReport = {
    chunks: [
      { file: "main.js", modules: [{ renderedBytes: 800 }, { renderedBytes: 100 }] },
      { file: "chunks/chapter-end-BBBBBBBB.js", modules: [{ renderedBytes: 620 }] },
      { file: "chunks/new-tool-CCCCCCCC.js", modules: [{ renderedBytes: 40 }] }
    ]
  };
  const rows = diffReports(oldReport, newReport);
  const byKey = new Map(rows.map((row) => [row.key, row]));
  assert.equal(byKey.get("main").delta, -100);
  assert.equal(byKey.get("main").status, "changed");
  assert.equal(byKey.get("chapter-end").delta, 120, "同名 chunk 换了 hash 也必须并到同一行");
  assert.equal(byKey.get("chapter-end").status, "changed");
  assert.equal(byKey.get("new-tool").status, "added");
  // 变化大的排前面，便于一眼看到元凶
  assert.equal(rows[0].key, "chapter-end");
});

test("diffReports：没有 modules 明细时退回 chunk bytes；移除的 chunk 标记 removed", () => {
  const rows = diffReports(
    { chunks: [{ file: "chunks/old-AAAAAAAA.js", bytes: 300 }] },
    { chunks: [{ file: "chunks/new-BBBBBBBB.js", bytes: 120 }] }
  );
  const byKey = new Map(rows.map((row) => [row.key, row]));
  assert.equal(byKey.get("old").status, "removed");
  assert.equal(byKey.get("old").delta, -300);
  assert.equal(byKey.get("new").status, "added");
});

test("bootBr / formatDiff：首屏 br 缺失时不编造数字", () => {
  assert.equal(bootBr({ entry: { bytesBr: 76598 } }), 76598);
  assert.equal(bootBr({}), null);
  const rows = [{ key: "main", before: 900, after: 800, delta: -100, status: "changed" }];
  const text = formatDiff("0.11.279", "0.11.280", rows, 76652, 76598);
  assert.match(text, /版本 0\.11\.279 -> 0\.11\.280/);
  assert.match(text, /main\s+-100/);
  assert.match(text, /开局三包 br：76652B -> 76598B（-54）/);
  const noBr = formatDiff("a", "b", rows, null, null);
  assert.match(noBr, /缺少 boot-bytes 报告，跳过/);
  // 输出稳定：同一份输入两次格式化逐字相同
  assert.equal(formatDiff("a", "b", rows, 1, 2), formatDiff("a", "b", rows, 1, 2));
});
