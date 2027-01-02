// 0.11.497：`qa:order` 量具的「站点判据」契约。
// 背景：旧口径用 path 去重判焦点环回到起点，而同一容器里的兄弟按钮 path 完全一样
// （设置面板 3 个缩放档位、12 个键位、图鉴 10 个章节），走到第 2 个兄弟就被当环路截断：
// 设置面板 DOM 里 17 个可聚焦元素只报 1 站，图鉴 12 个只报 2 站，站点数因此不可信。
// 这里把「元素身份判环路 / key 按 DOM 顺序定死 / 漏站进严格判据 / 命中祖先不算遮挡」四条钉死。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const pkg = JSON.parse(readFileSync(fileURLToPath(new URL("../../package.json", import.meta.url)), "utf8"));
const src = readFileSync(fileURLToPath(new URL("../../tools/focus-audit.cjs", import.meta.url)), "utf8");

test("TAB_STEP 用元素身份判重复，不再只比 path", () => {
  assert.match(src, /const repeat = el\.__focusAuditSeen === true;/);
  assert.match(src, /el\.__focusAuditSeen = true;/);
  assert.match(src, /repeat,/);
});

test("recordTabOrder 遇到 repeat 才收工，旧的 path 去重必须消失", () => {
  assert.match(src, /if \(step\.repeat\) break;/);
  assert.equal(/steps\.some\(\(item\) => item\.path === step\.path\)/.test(src), false);
});

test("key 按 DOM 顺序一次性定死，Tab 序列与漏站对差用同一套编号", () => {
  assert.match(src, /el\.__focusAuditKey = key;/);
  assert.match(src, /key: el\.__focusAuditKey \|\|/);
  // 开屏焦点自身算可达：它是焦点环的起点，Tab 只记录「到达」的站，永远收不到它。
  assert.match(src, /opened: el === activeEl/);
  assert.match(src, /!item\.opened && !visited\.has/);
});

test("小屏严格档有独立入口，跑的就是 320×480 那六个场景", () => {
  assert.equal(
    pkg.scripts?.["qa:order:small"],
    "ORDER_STRICT=1 ORDER_VIEWPORT=320x480 node tools/focus-audit.cjs --order --scene=hud,pause,pause-skill,shop-skill,abyss-choice,shop"
  );
});

test("详情条两条叠层场景进了默认场景集，四档视口都有严格入口", () => {
  // 0.11.498：qa:tap 一直有 itemSheet 场景，键盘档没有；详情条又在陷阱白名单里 ⇒「管没管住」没人量过。
  assert.match(src, /scene === "item-sheet"/);
  assert.match(src, /scene === "pause-sheet"/);
  // 0.11.515：默认场景集是导出常量 DEFAULT_SCENES，直接锁清单本身——0.11.498 就是这里漏了
  // pause-sheet（只在 --scene=pause-sheet 手工能跑，门禁从没量过），当时只断言前缀的写法查不出来。
  const { DEFAULT_SCENES } = require("../../tools/focus-audit.cjs");
  assert.equal(DEFAULT_SCENES.length, 15);
  assert.equal(new Set(DEFAULT_SCENES).size, 15, "默认场景集不能有重复项");
  assert.ok(DEFAULT_SCENES.includes("item-sheet"), "默认场景集必须包含 item-sheet");
  assert.ok(DEFAULT_SCENES.includes("pause-sheet"), "默认场景集必须包含 pause-sheet");
  assert.equal(
    DEFAULT_SCENES[DEFAULT_SCENES.indexOf("item-sheet") + 1],
    "pause-sheet",
    "pause-sheet 紧随 item-sheet（两条详情条叠层挨着）"
  );
  // 没传 --scene 时用的就是 DEFAULT_SCENES，别又退回一份内联字面量
  assert.match(src, /const SCENES = SCENE_ARG[\s\S]*?: DEFAULT_SCENES;/);
  // 0.11.525：顺序档两条详情条场景改走共享基线页 + 页内临时塞长锋；仅截图型 qa:focus 与 abyss-choice 单开 context。
  assert.match(src, /scene === "abyss-choice" \|\| \(!ORDER_ONLY && isSheetScene\(scene\)\)/);
  // 量不到 ≠ 判红：SKIP 前缀要走跳过分支，不能把整轮跑成异常退出。
  assert.match(src, /message\.startsWith\("SKIP:"\)/);
  // 0.11.515：844×390 折叠侧栏下格子零尺寸、boundingBox 为 null —— 必须抛 SKIP 前缀而不是硬错误
  assert.equal(/if \(!boxP\) throw new Error\("pause-sheet 场景取不到背包格坐标"\)/.test(src), false);
  assert.match(src, /if \(!boxP\) throw new Error\("SKIP:pause-sheet/);
  // item-sheet 同样：格子零尺寸时先抛 SKIP，别落到「前 8 个格没有可装备件」的误导报错
  assert.match(src, /if \(!box\) throw new Error\("SKIP:item-sheet 本档背包格不可见/);
  assert.equal(pkg.scripts?.["qa:order:land"], "ORDER_STRICT=1 ORDER_VIEWPORT=844x390 node tools/focus-audit.cjs --order");
  assert.equal(pkg.scripts?.["qa:order:tall"], "ORDER_STRICT=1 ORDER_VIEWPORT=390x844 node tools/focus-audit.cjs --order");
});

test("遮挡判据是五点采样，且裁剪祖先与祖先命中都豁免", () => {
  // 0.11.499：只量中心点会漏「中心可点、边缘被别的层压住」——按钮下半截被 sticky 条压住时手表点不到。
  // 0.11.529：可传入已算好的 rect（TAB_STEP 里已量过），裁剪祖先列表 hoist 到五点循环外只算一次。
  assert.match(src, /const COVER_SAMPLE = \(el, knownRect\) => \{\s*\n\s*const rect = knownRect \|\| el\.getBoundingClientRect\(\);/);
  assert.match(src, /const clipAncestors = \[\];\s*\n\s*for \(let node = el\.parentElement;/);
  assert.match(src, /\[0\.5, 0\.5, ""\]/);
  assert.match(src, /\[0\.15, 0\.15, "左上"\],/);
  assert.match(src, /\[0\.85, 0\.85, "右下"\]/);
  // 落在裁剪祖先可视框外的采样点要跳过（390×844 区域节点被 overflow 裁掉右半截，不是被盖住）
  assert.match(src, /clipsX/);
  assert.match(src, /if \(clipped\) continue;/);
  // 量具走注入的页内函数，不自带一份平行实现
  assert.match(src, /window\.__focusCoverSample\(el, rect\)/);
  assert.match(src, /window\.__focusCoverSample = \$\{COVER_SAMPLE\.toString\(\)\}/);
  // 自证测试要 require 这个文件，main 只能在直接运行时跑
  assert.match(src, /if \(require\.main === module\)/);
  // 0.11.503 起导出多了归档淘汰计划（planArchivePrune / isPinnedArchive），契约只要求 COVER_SAMPLE 在
  assert.match(src, /module\.exports = \{ COVER_SAMPLE,/);
  // 明细里带 path：同容器兄弟 label 一样，只印 label 看不出是哪站
  assert.match(src, /\$\{step\.covered\}\/\$\{step\.path\}/);
  assert.equal(pkg.scripts?.["test:ui:focus-cover-sample"], "node tests/ui-focus-cover-sample.cjs");
});

test("严格判据包含漏站与遮挡，且命中祖先不算遮挡", () => {
  assert.match(src, /missCount === 0/);
  assert.match(src, /hit\.contains\(el\)/);
  assert.match(src, /gridWraps\.push/);
});

test("漏站无条件计算，不靠 --dump 才查（严格档不能是假严格）", () => {
  // 0.11.500：missCount 从 dump.missed 累加，而 dump 以前只在带 --dump 时才算，
  // 于是 qa:order:strict/land/tall/small 的 missCount 恒为 0，「漏站进严格判据」名存实亡。
  // 0.11.531：走后不可达清单与最终可聚焦清单合并为一次 snapshotOrderEnd 页内 evaluate，仍无条件读。
  assert.match(src, /const post = await snapshotOrderEnd\(page\);/);
  assert.match(src, /const dom = post\.dom;\n\s+const visited = new Set/);
  assert.match(src, /const missed = dom\.dom\.filter/);
  assert.match(src, /dom: DUMP_PATH \? dom\.dom : dom\.dom\.length/);
  // 无条件读的这段不能重新被 DUMP_PATH 包起来
  assert.equal(/if \(DUMP_PATH\) \{\s*(?:const dom|const post =)/.test(src), false);
});

test("漏站复走一次：两次取漏站更少的那份，并标记 retried", () => {
  assert.match(src, /for \(let attempt = 0; attempt < 2; attempt \+= 1\) \{/);
  assert.match(src, /if \(!best \|\| missedCount < \(best\.dump\?\.missed\?\.length \|\| 0\)\) best = summary;/);
  assert.match(src, /if \(attempt > 0\) summary\.retried = true;/);
  assert.match(src, /if \(missedCount === 0\) break;/);
});

test("重渲染换掉节点后现场补号，兄弟不能退化成同一个 path", () => {
  // 0.11.500：HUD 冷却/血量变化会重建技能栏，预标的 __focusAuditKey 跟着丢，
  // 六个技能键一起退化成 #skillBar>button.skill-button → repeat 提前成立、Tab 半路收工，
  // 实测 320x480 的「6雷狱」因此被误报漏站。
  assert.match(src, /const lazilyNumbered = \(\) => \{/);
  assert.match(src, /key: el\.__focusAuditKey \|\| lazilyNumbered\(\)/);
  // 补号必须与 MARK_FOCUSABLES 同一套过滤：disabled / tabindex=-1 / 尺寸不足都不算
  assert.match(src, /if \(sib\.tagName !== targetTag \|\| first\(sib\) !== targetCls\) continue;/);
  // 0.11.501：补号改成「同父同标签同 class 同 data-* 的结构顺位」，与 MARK_FOCUSABLES 一致
  assert.match(src, /return index > 1 \? `\$\{selfPath\}~\$\{index\}` : selfPath;/);
});

test("发布门禁接在两条部署通道上（有消失站/新增漏站就中止发布）", () => {
  // 0.11.501：dump diff 只有真的挂进发布流程才拦得住回归。0.11.496「qa:focus 120 vs qa:order 121」
  // 那类问题查了两轮，就是因为发版时没人跑跨版本比对。
  assert.equal(pkg.scripts?.["qa:release-gate"], "bash tools/focus-dump-release.sh");
  const tencent = readFileSync(fileURLToPath(new URL("../../tools/deploy-tencent.sh", import.meta.url)), "utf8");
  const instabox = readFileSync(fileURLToPath(new URL("../../tools/deploy-instabox.sh", import.meta.url)), "utf8");
  for (const [name, script] of [
    ["腾讯云", tencent],
    ["Instabox", instabox]
  ]) {
    assert.match(script, /SKIP_FOCUS_GATE/, `${name}通道缺少门禁开关`);
    assert.match(script, /focus-dump-release\.sh/, `${name}通道没接发布门禁`);
    // 门禁失败必须中止发布（die / exit 1），不能只打印一句警告就继续发
    assert.match(script, /键盘可达性门禁未通过/, `${name}通道门禁失败没中止`);
  }
});

test("漏站打印带几何诊断（视口外 / 被哪个 overflow 祖先裁掉）", () => {
  // 0.11.501：只说「这一站没走到」没法判断是不是布局问题，带上 inView/clippedBy 才能一眼分清。
  assert.match(src, /inView,?\n?\s*clippedBy/);
  assert.match(src, /const inView =/);
  assert.match(src, /clippedBy = node\.id \? `#\$\{node\.id\}`/);
  assert.match(src, /被 \$\{miss\.clippedBy\} 裁掉/);
});

test("发布门禁默认比两档视口，小屏用独立场景集，逐档 diff（0.11.502）", () => {
  // 0.11.500 的真回归（技能栏第 6 键 320×480 走不到）桌面档全绿，只比 1280×800 的门禁恰好漏掉它。
  const script = readFileSync(fileURLToPath(new URL("../../tools/focus-dump-release.sh", import.meta.url)), "utf8");
  // 默认两档，不是只跑桌面
  assert.match(script, /FOCUS_VIEWPORTS:-.*1280x800,320x480/, "门禁默认档必须包含小屏 320x480");
  // 0.11.508：四档一律跑默认全量 14 场景，不再给小屏缩减场景集。
  // 实测 320×480 全量 14 场景 52s / 121 站（6 场景 10s / 54 站），且 8 个场景此前完全没进过小屏门禁。
  assert.equal(/scenes_for/.test(script), false, "门禁不应再按视口缩减场景集（0.11.508 起全量）");
  assert.equal(/--scene=/.test(script), false, "门禁四档都走默认全量场景，不传 --scene");
  assert.match(script, /严格档 \$VP（默认全量场景）/, "日志应显式写明默认全量场景");
  // 逐档 diff，且把视口传给 diff 工具
  assert.match(script, /node tools\/focus-dump-diff\.mjs "--viewport=\$VP"/);
  // 任一档有消失站/新增漏站都要让整条门禁失败
  assert.match(script, /GATE_FAIL=1/);
  assert.match(script, /汇总：\$\{SUMMARY\[\*\]\}/);
});

test("门禁汇总行带基线版本、收据记 baselines（0.11.510）", () => {
  // 0.11.507 的旧档假绿教训：汇总只印 `1280x800 PASS`，看不出比的是 0.11.508→0.11.509 还是旧档。
  const script = readFileSync(fileURLToPath(new URL("../../tools/focus-dump-release.sh", import.meta.url)), "utf8");
  // diff 输出先收进变量再原样打印，从中解析 BASELINE 行
  assert.match(script, /DIFF_OUT="\$\(node tools\/focus-dump-diff\.mjs "--viewport=\$VP"\)"/);
  assert.match(script, /BASE="\$\(printf '%s\\n' "\$DIFF_OUT" \| sed -n 's\/\^BASELINE \/\/p' \| head -1\)"/);
  // 汇总元素带基线：`$VP PASS（$BASE）`；无 BASELINE 行时退回纯 PASS
  assert.match(script, /SUMMARY\+=\("\$VP PASS（\$BASE）"\)/);
  assert.match(script, /SUMMARY\+=\("\$VP PASS"\)/);
  // 收据里写 baselines 字段
  assert.match(script, /baselines/);
  assert.match(script, /BASELINES="\$\(IFS=';'; echo "\$\{BASE_PAIRS\[\*\]\}"\)"/);
  // diff 工具本身：自动选档打 BASELINE 行、首档打 BASELINE 首档、只认纯数字点分版本
  const diffTool = readFileSync(fileURLToPath(new URL("../../tools/focus-dump-diff.mjs", import.meta.url)), "utf8");
  assert.match(diffTool, /lines\.push\(`BASELINE \$\{verA\} → \$\{verB\}`\)/);
  assert.match(diffTool, /BASELINE 首档/);
  assert.match(diffTool, /function isVersionString\(value\)/);
});

test("四档耗时监控：每档耗时进日志 / 收据 durationsMs / 历史 jsonl（0.11.512）", () => {
  // 加档位或场景前要先知道现在多慢：每档前后取纳秒时间，耗时写进日志、收据与本地历史。
  const script = readFileSync(fileURLToPath(new URL("../../tools/focus-dump-release.sh", import.meta.url)), "utf8");
  assert.match(script, /T0="\$\(date \+%s%N\)"/);
  assert.match(script, /T1="\$\(date \+%s%N\)"/);
  assert.match(script, /VP_MS=\$\(\( \(T1 - T0\) \/ 1000000 \)\)/);
  assert.match(script, /TOTAL_MS=\$\(\( TOTAL_MS \+ VP_MS \)\)/);
  assert.match(script, /DUR_PAIRS\+=\("\$VP=\$\{VP_MS\}ms"\)/);
  assert.match(script, /严格档 \$VP 耗时 \$\{VP_MS\}ms/);
  assert.match(script, /严格档耗时合计 \$\{TOTAL_MS\}ms/);
  assert.match(script, /DURATIONS="\$\(IFS=';'; echo "\$\{DUR_PAIRS\[\*\]\}"\)"/);
  // 收据字段 + 历史文件
  assert.match(script, /durationsMs/);
  assert.match(script, /totalMs/);
  assert.match(script, /focus-gate-history\.jsonl/);
  assert.match(script, /· 耗时 \$\{TOTAL_MS\}ms/);
});

test("HUD 长齐等待下沉到全部非 title 场景，title 不再空等懒包（0.11.516/0.11.522）", () => {
  // 0.11.515 排查耗时：0.11.500 加的 waitForHudSettled 被错插进 `scene === "title"` 早退分支，
  // 其余 14 个场景一直靠固定 waitForTimeout(500) 赌时序——2 路并行跑 hud 就多出 1 站。
  // 0.11.522：title 只有静态职业卡浮层，不进游戏，没必要等 HUD 懒包稳定窗；把它从 title 删掉。
  const titleIdx = src.indexOf('if (scene === "title")');
  const normalIdx = src.indexOf("await enterGame(page, BASE_URL");
  assert.ok(titleIdx > 0 && normalIdx > titleIdx, "解析不到 title 分支 / 非 title 入口");
  // 非 title 路径：进游戏（跳过固定 200ms 尾缓冲）→ 一次装配页内顺序档助手 → 条件等待 HUD 长齐
  const normal = src.slice(normalIdx);
  assert.match(normal, /await enterGame\(page, BASE_URL, \{ tailWait: 0, eagerUi: ORDER_ONLY \}\);/);
  assert.match(normal, /if \(ORDER_ONLY\) await ensureOrderHelpers\(page\);[\s\S]{0,400}?await waitForHudSettled\(page\);/);
  // 旧的固定 500ms 等待不能留在 shop 分支前面
  assert.equal(/await page\.waitForTimeout\(500\);\s*\n\s*if \(scene === "shop"\)/.test(src), false);
  // title 分支不再等 HUD 懒包
  assert.equal(/await waitForHudSettled\(page\)/.test(src.slice(titleIdx, normalIdx)), false);
});

test("门禁提速的可等待信号：hudPanels 标记、装饰图补水、开页置前、250ms 稳定窗（0.11.522）", () => {
  const hud = readFileSync(fileURLToPath(new URL("../../game/src/render-hud.js", import.meta.url)), "utf8");
  const entry = readFileSync(fileURLToPath(new URL("../../tests/game-entry.cjs", import.meta.url)), "utf8");
  // 懒包应用完 pending 后打标记，门禁先等它就绪再算稳定窗
  assert.match(hud, /pendingPanels\.clear\(\);[\s\S]{0,160}document\.documentElement\.dataset\.hudPanels = "1";/);
  assert.match(src, /document\.documentElement\.dataset\.hudPanels === "1"/);
  // 首帧后 700ms 的装饰图补水也要等属性消费完，避免四路并行下 Tab 撞上补水出现末尾 @body 差
  assert.match(src, /!document\.querySelector\("img\[data-ui-src\], img\[data-status-src\]"\)/);
  // 新页先置前，键盘焦点稳定留在文档内（0.11.524 起新页创建在 openScene 的 else 分支里）
  assert.match(src, /page = await saveContext\.newPage\(\);[\s\S]{0,220}await page\.bringToFront\(\);/);
  // 稳定窗 0.11.522 由 400ms 收到 250ms；0.11.523 起顺序档改读 HUD_STABLE_MS（100ms / 截图档 250ms）
  assert.match(src, /return Date\.now\(\) - state\.at >= minStableMs;/);
  assert.match(src, /const HUD_STABLE_MS = ORDER_ONLY \? 100 : 250;/);
  // enterGame 默认仍保留 200ms 尾缓冲，仅门禁显式传 tailWait: 0
  assert.match(entry, /async function enterGame\(page, baseUrl, \{ tailWait = 200, eagerUi = false \} = \{\}\)/);
  assert.match(entry, /if \(tailWait > 0\) await page\.waitForTimeout\(tailWait\);/);
});

test("夹具技能冷却清零 + 禁用键守卫，hud 站点数不随墙钟漂移（0.11.516）", () => {
  // 夹具 1 号技能带 2.5 秒冷却；无头页 dt 只有墙钟 ~0.44 倍，这 2.5 秒要 ~7.5 秒才掉完，
  // 冷却中的技能键 disabled 不进 Tab → 串行量 40 站、慢一点/并行量 41 站，四档 diff 会随机冒「消失站」。
  assert.match(src, /save\.player\.cooldowns = \(save\.player\.cooldowns \|\| \[\]\)\.map\(\(\) => 0\);/);
  // 签名里带禁用键个数，等待条件里遇到禁用键继续等
  assert.match(src, /#skillBar>button\.skill-button:disabled/);
  assert.match(src, /if \(document\.querySelectorAll\("#skillBar>button\.skill-button:disabled"\)\.length > 0\) \{/);
});

test("四档严格档默认四路并行、收据记 wallMs，归档淘汰撞 ENOENT 不算错（0.11.516/0.11.519）", () => {
  const script = readFileSync(fileURLToPath(new URL("../../tools/focus-dump-release.sh", import.meta.url)), "utf8");
  // 0.11.519：默认并行从 2 路提到 4 路（四档一次全发；FOCUS_GATE_JOBS=2/1 可降档）
  assert.match(script, /JOBS="\$\{FOCUS_GATE_JOBS:-4\}"/);
  assert.match(script, /run_strict_job "\$VP" &/);
  assert.match(script, /wait "\$\{STRICT_PIDS\[\$i\]\}"/);
  assert.match(script, /wallMs/);
  assert.match(script, /严格档墙钟 \$\{WALL_MS\}ms/);
  // 并行 prune 同一批旧归档时后手会撞 ENOENT，要吞掉 ENOENT、其它错误照抛
  assert.match(src, /if \(!error \|\| error\.code !== "ENOENT"\) throw error;/);
});

test("门禁终态快路径：eagerUi 仅顺序档启用、等启动收尾再撤揭示、提前补水、稳定窗分档与冻结 rAF（0.11.523）", () => {
  const entry = readFileSync(fileURLToPath(new URL("../../tests/game-entry.cjs", import.meta.url)), "utf8");
  // eagerUi 默认 false：普通 149 条 UI 与截图型 qa:focus 仍走真实启动时序（800ms 揭示 / 700ms 补水）
  assert.match(entry, /async function enterGame\(page, baseUrl, \{ tailWait = 200, eagerUi = false \} = \{\}\)/);
  // 只允许顺序档显式开启
  assert.match(src, /await enterGame\(page, BASE_URL, \{ tailWait: 0, eagerUi: ORDER_ONLY \}\);/);
  // 等启动流程收尾（__oneknifeGameBooted）再撤首屏门闩，避免读档/选职业二次 releaseClassPending 又等满 800ms
  assert.match(
    entry,
    /if \(eagerUi\) \{[\s\S]{0,1600}window\.__oneknifeGameBooted === true[\s\S]{0,300}classList\.remove\("class-pending", "class-revealing"\)/
  );
  // 提前等非关键 CSS 生效，并按 hydrateImages 同口径消费两批装饰图属性（只改 img）
  assert.match(entry, /await ensureDeferredCss\(page\);/);
  assert.match(entry, /for \(const attr of \["data-status-src", "data-ui-src"\]\)/);
  assert.match(entry, /img\.src = img\.getAttribute\(attr\);[\s\S]{0,80}img\.removeAttribute\(attr\);/);
  // 稳定窗分档：顺序档 100ms、普通截图档 250ms；参数从外部传入页内等待函数
  assert.match(src, /const HUD_STABLE_MS = ORDER_ONLY \? 100 : 250;/);
  assert.match(src, /return Date\.now\(\) - state\.at >= minStableMs;/);
  assert.match(src, /\{ signatureSource: HUD_SIGNATURE\.toString\(\), minStableMs: HUD_STABLE_MS \}/);
  // 顺序档冻结游戏 rAF，避免四路并行时绘制抢 CPU；漏站重走时新页重新冻结
  assert.match(
    src,
    /const freezeGameLoop = \(target\) =>[\s\S]{0,260}window\.__focusOriginalRaf[\s\S]{0,120}window\.requestAnimationFrame = \(\) => 0;/
  );
  assert.match(src, /await freezeGameLoop\(page\);/);
  assert.match(
    src,
    /page = await openScene\(context, scene\);\s*\n\s*if \(ORDER_ONLY\) await disableOrderMotion\(page\);\s*\n\s*if \(reusable\) sharedPage = page;\s*\n\s*await freezeGameLoop\(page\);/
  );
});

test("顺序档同夹具场景复用基线页：只做浮层回收与动作、逐场景清残状态（0.11.524/0.11.525/0.11.527）", () => {
  // 12 个同夹具场景共用一张基线页；只剩 title（无存档职业卡）仍新开页（abyss-choice 见 0.11.527 用例）。
  assert.match(src, /function canReuseBaselinePage\(scene\) \{\s*\n\s*return scene !== "title";/);
  // 0.11.525：详情条组（item-sheet / pause-sheet）在顺序档也复用基线页，页内借 e2e 测试桥临时塞入同一件长锋。
  assert.match(src, /function isSheetScene\(scene\) \{\s*\n\s*return scene === "item-sheet" \|\| scene === "pause-sheet";/);
  assert.match(src, /async function ensureFocusBlade\(page\)/);
  assert.match(src, /await ensureFocusBlade\(page\)/);
  assert.match(src, /state\.inventory = \[blade, \.\.\.\(state\.inventory \|\| \[\]\)\.filter\(\(item\) => item\.id !== blade\.id\)\];/);
  assert.match(src, /if \(ORDER_ONLY && isSheetScene\(scene\)\) await ensureFocusBlade\(page\);/);
  // 截图型 qa:focus 仍逐场景新页 + 存档夹具塞长锋，不碰页内注入。
  assert.match(
    src,
    /if \(!ORDER_ONLY && isSheetScene\(scene\)\) \{[\s\S]{0,220}save\.inventory = \[FOCUS_BLADE, \.\.\.\(save\.inventory \|\| \[\]\)\];/
  );
  // 仅顺序档启用；截图型 qa:focus 仍逐场景新页，避免共享任何状态。
  assert.match(src, /const reusable = ORDER_ONLY && canReuseBaselinePage\(scene\);/);
  assert.match(src, /page = await openScene\(context, scene, reusable \? sharedPage : null\);/);
  // 复用页入口：先置前（中间可能穿插 abyss-choice 新页抢焦点），还原冻结 rAF，按真实 Escape 路径关层。
  assert.match(
    src,
    /if \(reusePage\) \{[\s\S]{0,240}await page\.bringToFront\(\);[\s\S]{0,120}await resetSharedScene\(page, \{ keepBlade: isSheetScene\(scene\) \}\);/
  );
  // 离开详情条组后把临时长锋摘掉并重渲染，后续模态场景回到干净基线；详情条组内保留。
  assert.match(src, /async function resetSharedScene\(page, \{ keepBlade = false \} = \{\}\)/);
  assert.match(
    src,
    /if \(keepBladeFlag\) return;[\s\S]{0,300}state\.inventory = state\.inventory\.filter\(\(item\) => item\.id !== bladeId\);[\s\S]{0,80}api\.renderAll\(\);/
  );
  assert.match(src, /if \(window\.__focusOriginalRaf\) window\.requestAnimationFrame = window\.__focusOriginalRaf;/);
  assert.match(src, /if \(state\.hasOpenLayer\) await page\.keyboard\.press\("Escape"\);/);
  assert.match(src, /!paused[\s\S]{0,160}timeout: 8000, polling: 4/);
  // 清上一场景 TAB_STEP 留下的 __focusAuditSeen，否则顶栏同批按钮被判 repeat 提前收工（shop 14→6 站）。
  assert.match(src, /delete el\.__focusAuditSeen;/);
  // 复用页不再重复整页启动；首建页才 armLazyA11y，焦点陷阱装一次持续生效。
  assert.match(src, /if \(!reusePage\) await armLazyA11y\(page\);/);
  // 面板隐藏时浏览器会保留内部滚动位置，重新打开后按 role=dialog 归零，与 fresh page 同口径。
  assert.match(src, /querySelectorAll\('\[role="dialog"\], \[role="dialog"\] \*'\)/);
  // 漏站重走仍换全新页并更新 sharedPage；复用页不逐场景关闭，循环结束统一关。
  assert.match(src, /if \(reusable\) sharedPage = page;/);
  assert.match(src, /if \(!reusable\) await closeScenePage\(page\);/);
  assert.match(src, /if \(sharedPage\) await closeScenePage\(sharedPage\);/);
});

test("顺序档 abyss-choice 挪到最后复用基线页并页内切 F5 夹具（0.11.527）", () => {
  // 0.11.527：abyss-choice 顺序档不再单开 context + 整页启动（约 1.23s/档）；改为执行顺序挪到最后，
  // 复用共享基线页：载入地图包并 ensureAbyssMap(5) → 写 F5 清层夹具 → loadMap → 生产 checkMapCompletion 置 completed → renderAll。
  assert.match(src, /async function enterAbyssFixture\(page\)/);
  assert.match(src, /if \(ORDER_ONLY && scene === "abyss-choice"\) await enterAbyssFixture\(page\);/);
  assert.match(src, /mapsModule\.ensureAbyssMap\(5\);/);
  assert.match(src, /api\.testApi\.loadMap\("abyss-F5", 480, 780, true\);/);
  assert.match(src, /api\.modules\.main\.checkMapCompletion\(\);/);
  assert.match(src, /api\.testApi\.renderAll\(\);/);
  // 执行顺序挪到最后（不需要回滚基线地图状态），输出/归档前按原 SCENES 重排，顺序口径不变。
  assert.match(
    src,
    /const EXEC_SCENES =\s*\n\s*ORDER_ONLY && SCENES\.includes\("abyss-choice"\) \? \[\.\.\.SCENES\.filter\(\(scene\) => scene !== "abyss-choice"\), "abyss-choice"\] : SCENES;/
  );
  assert.match(src, /for \(const scene of EXEC_SCENES\) \{/);
  assert.match(src, /if \(ORDER_ONLY\) orders\.sort\(\(a, b\) => SCENES\.indexOf\(a\.scene\) - SCENES\.indexOf\(b\.scene\)\);/);
  // 单独 --scene=abyss-choice 首场景（无共享基线页）仍保留 ownContext 兜底路径。
  assert.match(src, /scene === "abyss-choice" \|\| \(!ORDER_ONLY && isSheetScene\(scene\)\)/);
});

test("title 场景等 main.js 启动完成再装配焦点陷阱，不再固定睡 500ms（0.11.525）", () => {
  const titleIdx = src.indexOf('if (scene === "title")');
  const titleBlock = src.slice(titleIdx, src.indexOf("const save =", titleIdx));
  // 静态职业卡在 index.html 立即可见；必须等 __oneknifeGameBooted（main.js 异步 import 收尾、arm 监听已挂）。
  assert.match(titleBlock, /window\.__oneknifeGameBooted === true && modal && !modal\.classList\.contains\("hidden"\)/);
  assert.equal(/await page\.waitForTimeout\(500\)/.test(titleBlock), false, "title 不能再靠固定 500ms 掩盖启动竞态");
  assert.match(titleBlock, /await armLazyA11y\(page\);/);
});

test("顺序档跳过画布像素轮询与叠层固定等待，改等焦点真正落入叠层（0.11.526）", () => {
  const entry = readFileSync(fileURLToPath(new URL("../../tests/game-entry.cjs", import.meta.url)), "utf8");
  // 顺序档只读 DOM 焦点顺序，不需要等画布出现非黑像素；整屏 getImageData 轮询在四路并行下白吃 CPU。
  // 普通 UI 用例与截图型 qa:focus（eagerUi=false）仍保留画布像素等待。
  assert.match(entry, /if \(!eagerUi\) \{\s*await page\.waitForFunction\(/);
  assert.match(entry, /getContext\("2d"\)\.getImageData\(0, 0, canvas\.width, canvas\.height\)/);

  // 叠层打开后的固定 60/80ms 在顺序档改为条件等待焦点陷阱把焦点送进目标叠层；截图型回退到原固定等待。
  assert.match(
    src,
    /async function settleFocusTrap\(page, selector, \{ display = null, fallbackMs = 80 \} = \{\}\) \{[\s\S]{0,220}if \(!ORDER_ONLY\) \{[\s\S]{0,80}await page\.waitForTimeout\(fallbackMs\);\s*return;/
  );
  assert.match(src, /return Boolean\(document\.activeElement && el\.contains\(document\.activeElement\)\);/);
  for (const selector of ["#pauseOverlay", "#abyssBlessingModal", "#settingsModal", "#bestiaryModal", "#skillModal", "#itemSheet"]) {
    assert.ok(src.includes(`settleFocusTrap(page, "${selector}"`), `缺少 ${selector} 的焦点条件等待`);
  }
  assert.match(src, /settleFocusTrap\(page, "#itemSheet", \{ display: "flex", fallbackMs: 60 \}\);/);
  assert.match(src, /settleFocusTrap\(page, "#pauseOverlay", \{ fallbackMs: 60 \}\);/);

  // abyss-choice 顺序档不再固定睡 120ms 再查弹层；renderAll 后按短轮询直接接住弹出，再等焦点落入。
  assert.match(src, /if \(!ORDER_ONLY\) await page\.waitForTimeout\(120\);/);
  assert.match(src, /polling: ORDER_ONLY \? 4 : "raf"/);

  // 焦点陷阱安装后的 40ms 绘制缓冲、商店打开后的 80/60ms 缓冲在顺序档全部去掉。
  assert.match(src, /if \(!ORDER_ONLY\) await page\.waitForTimeout\(40\);/);
  assert.match(src, /if \(!ORDER_ONLY\) await page\.waitForTimeout\(80\);/);
  assert.equal((src.match(/if \(!ORDER_ONLY\) await page\.waitForTimeout\(60\);/g) || []).length, 3);
  // 真实长按与截图型每站 80ms 稳定等待不能砍。
  // 0.11.530：长按仍真实按住鼠标等生产阈值（input.js LONG_PRESS_MS=480ms），只把固定 700ms 改成
  // 等 #itemSheet 真正 display:flex 就松手（两处），去掉阈值之后的空耗时间。
  assert.equal((src.match(/await page\.waitForTimeout\(700\);/g) || []).length, 0);
  assert.equal(
    (
      src.match(
        /await page\.mouse\.down\(\);[\s\S]{0,260}?document\.getElementById\("itemSheet"\)\?\.style\.display === "flex"[\s\S]{0,120}?await page\.mouse\.up\(\);/g
      ) || []
    ).length,
    2
  );
  assert.equal((src.match(/^      await page\.waitForTimeout\(80\);$/gm) || []).length, 2);
});

test("title 页内读档转基线页：重启主循环、拨回聚焦起点、失败回退新开页（0.11.528）", () => {
  // 0.11.528：顺序档只剩 title 新开页；量完不关页，直接页内写 mage 基线存档并走生产 loadGame/loadRender 转基线页，
  // 后续 13 个复用场景吃同一张页，省掉整页 newPage + goto + 冷启动。
  assert.match(src, /async function enterBaselineFixture\(page\)/);
  // 先还原被 freezeGameLoop 换掉的 rAF，再通过 e2e 桥重启生产 frame 循环（否则 HUD 懒包/首帧永远不再跑，实测 8s 超时）。
  assert.match(src, /window\.requestAnimationFrame = window\.__focusOriginalRaf;\s*\n\s*window\.__focusOriginalRaf = null;/);
  assert.match(src, /api\.modules\.main\.restartFrame\(\);/);
  // title 的 modal-focus 会先聚焦 #classModal；隐藏后顺序聚焦起点卡在模态按钮位置，hud 首圈 Tab 落空。
  // 用临时 tabindex=-1 把起点拨回文档开头，且必须立即摘掉（否则后续场景 body.focus() 抢焦点、整圈错位一站）。
  assert.match(src, /document\.body\.setAttribute\("tabindex", "-1"\);/);
  assert.match(src, /document\.body\.focus\(\{ preventScroll: true \}\);/);
  assert.match(src, /document\.body\.removeAttribute\("tabindex"\);/);
  // 页内写基线存档 + 分步调用生产读档/绘制桥；合在一个 evaluate 里串 await 会偶发 Promise GC。
  assert.match(src, /localStorage\.setItem\(key, JSON\.stringify\(save\)\);/);
  assert.match(src, /api\.modules\.main\.loadGame\(\)/);
  assert.match(src, /api\.modules\.main\.loadRender\(\)/);
  assert.equal(/await api\.modules\.main\.loadGame\(\)[\s\S]{0,120}await api\.modules\.main\.loadRender\(\)/.test(src), false);
  // 读档后按与 enterGame eagerUi 同口径撤门闩、消费装饰图占位、挂 deferred CSS link（先发请求不等结果）、
  // 补五点采样；先等 HUD 懒包/稳定窗，再等 deferred CSS 生效与两帧几何稳定（0.11.529 重排，让 CSS 下载与 HUD 等待重叠）。
  assert.match(src, /document\.body\.classList\.remove\("class-pending", "class-revealing"\);/);
  // 0.11.530：五点采样与其余页内助手统一在 title 分支/新开页的 ensureOrderHelpers 里装配，
  // 读档转基线不再单塞一次 COVER_SAMPLE。
  assert.match(
    src,
    /async function ensureOrderHelpers\(page\) \{[\s\S]{0,800}?window\.__focusCoverSample = \$\{COVER_SAMPLE\.toString\(\)\};/
  );
  assert.equal(/await page\.evaluate\(`window\.__focusCoverSample = \$\{COVER_SAMPLE\.toString\(\)\};`\);/.test(src), false);
  assert.match(
    src,
    /link\.dataset\.deferredCss = "1";\s*\n\s*link\.href = "game-deferred\.css\?v=e2e";\s*\n\s*document\.head\.appendChild\(link\);/
  );
  assert.match(src, /await waitForHudSettled\(page\);\s*\n\s*await waitForDeferredCss\(page\);/);
  // 仅顺序档 title 且「后面还有可复用场景」才转；失败只 warn 并关页，让下一场景按原逻辑新开基线页。
  assert.match(
    src,
    /const laterReusable =\s*\n\s*ORDER_ONLY && scene === "title" && !sharedPage && EXEC_SCENES\.slice\(EXEC_SCENES\.indexOf\(scene\) \+ 1\)\.some\(\(item\) => canReuseBaselinePage\(item\)\);/
  );
  assert.match(src, /await enterBaselineFixture\(page\);\s*\n\s*sharedPage = page;/);
  assert.match(src, /title 页内读档转基线失败，回退新开基线页/);
  assert.match(src, /await closeScenePage\(page\);/);
  // 只透出测试桥：生产 main 把 loadGame/loadRender/restartFrame 交给 e2e bridge，玩法逻辑不动。
  const bridge = readFileSync(fileURLToPath(new URL("../../game/src/e2e-bridge.js", import.meta.url)), "utf8");
  const mainSrc = readFileSync(fileURLToPath(new URL("../../game/src/main.js", import.meta.url)), "utf8");
  assert.match(bridge, /main: \{ updateEntities, checkMapCompletion, defeat, die, loadGame, loadRender, restartFrame \}/);
  assert.match(mainSrc, /restartFrame: \(\) => requestAnimationFrame\(frame\)/);
  assert.match(mainSrc, /installE2EBridge\(\{[\s\S]{0,2200}loadGame,[\s\S]{0,200}loadRender,/);
});

test("顺序档开店等 shop-ui 两帧 scrollIntoView 落完再冻结 rAF，消除『位移 1 站』假红（0.11.528）", () => {
  // 0.11.527 旧版同源码在交替 A/B 中也复现：卡片 visible 后立刻 freezeGameLoop，与 shop-ui 的两帧 scrollIntoView 竞态，
  // #shopSidebar 滚动位置时有时无，#shopPotionBtn 99px vs 646px，diff 位移 1~6 站导致 ORDER 失败。
  assert.match(src, /async function openShopCard\(page\) \{/);
  assert.match(src, /await page\.keyboard\.press\("KeyF"\);/);
  assert.match(
    src,
    /await page\.waitForFunction\(\(\) => !document\.getElementById\("shopCard"\)\?\.classList\.contains\("hidden"\), null, \{ timeout: 8000, polling: ORDER_ONLY \? 4 : "raf" \}\);/
  );
  // 顺序档在 visible 后必须排两帧 rAF 等滚动回调落完（第一帧套第二帧，与 shop-ui 的嵌套 rAF 同序）。
  assert.match(
    src,
    /if \(ORDER_ONLY\) \{\s*\n\s*await page\.evaluate\(\s*\n\s*\(\) =>\s*\n\s*new Promise\(\(resolve\) => \{\s*\n\s*requestAnimationFrame\(\(\) => requestAnimationFrame\(\(\) => resolve\(\)\)\);/
  );
  // 四个开店场景（shop / shop-skill / shop-settings / shop-bestiary）统一走 openShopCard，不允许漏改回直接 KeyF。
  assert.equal((src.match(/await openShopCard\(page\);/g) || []).length, 4);
  assert.equal((src.match(/await page\.keyboard\.press\("KeyF"\);/g) || []).length, 1);
  assert.equal(src.includes("pressShopKey"), false);
});

test("顺序档门禁再提速：停动效、TAB_STEP 预注入、读档前同步准备合并（0.11.529）", () => {
  // 0.11.529：顺序档只量静态 DOM 焦点顺序/几何，先停掉生产 CSS 动画/过渡/平滑滚动；
  // 否则无头软件光栅下即使主循环冻结，图片/盒阴影/背景动画仍持续烧 CPU（实测单档省约 1.3s CPU、四档墙钟约 2.3s）。
  assert.match(
    src,
    /const ORDER_MOTION_CSS = "\*,\*::before,\*::after\{animation:none!important;transition:none!important;scroll-behavior:auto!important\}"/
  );
  assert.match(src, /if \(ORDER_ONLY\) await disableOrderMotion\(page\);/);
  assert.match(src, /await page\.addStyleTag\(\{ content: ORDER_MOTION_CSS \}\);/);
  assert.match(src, /if \(page\.__focusMotionOff\) return;/);
  // 普通截图型 qa:focus 不注入：仍按真实动画/过渡帧截图判焦点环可见性。
  assert.equal((src.match(/await disableOrderMotion\(page\);/g) || []).length, 2);

  // 0.11.530：TAB_STEP 及 MARK_FOCUSABLES / DOM_DISABLED_KEYS / COVER_SAMPLE / HUD_SIGNATURE
  // 整页一次装配（ensureOrderHelpers），之后逐站与逐场景只传短表达式调用页内函数；原实现每站/每场景
  // 都把整段函数源码重新序列化、在页内重新编译。
  assert.match(
    src,
    /async function ensureOrderHelpers\(page\) \{[\s\S]{0,900}?window\.__focusCoverSample = \$\{COVER_SAMPLE\.toString\(\)\};[\s\S]{0,900}?window\.__focusTabStep = \$\{TAB_STEP\.toString\(\)\};[\s\S]{0,900}?window\.__focusMarkFocusables = \$\{MARK_FOCUSABLES\.toString\(\)\};[\s\S]{0,900}?window\.__focusDomDisabledKeys = \$\{DOM_DISABLED_KEYS\.toString\(\)\};[\s\S]{0,900}?window\.__focusHudSignature = \$\{HUD_SIGNATURE\.toString\(\)\};/
  );
  assert.match(src, /if \(!ORDER_ONLY \|\| page\.__focusOrderHelpersInstalled\) return;/);
  // 0.11.531：逐站读取改走 CDP Runtime.evaluate（与 Tab keydown 同一协议会话），不再每站 page.evaluate。
  assert.match(src, /expression: "window\.__focusTabStep\(\)",\s*\n\s*returnByValue: true/);
  assert.equal(/const step = await page\.evaluate\(TAB_STEP\);/.test(src), false);
  assert.match(src, /window\.__focusMarkFocusables\(\);/);
  // 0.11.531：开场景首站/走前不可达/初始定 key 合并进 snapshotOrderStart。
  assert.match(
    src,
    /async function snapshotOrderStart\(page\) \{[\s\S]{0,500}?const openFocus = window\.__focusTabStep\(\);[\s\S]{0,120}?const disabledKeys = window\.__focusDomDisabledKeys\(\);[\s\S]{0,120}?window\.__focusMarkFocusables\(\);/
  );
  assert.match(src, /const disabledBefore = new Set\(start\.disabledKeys\);/);

  // 读档前的还原 rAF / 写存档 / 重启主循环 / 焦点归零合并为一次 page.evaluate（原为四次往返）。
  assert.match(
    src,
    /const api = window\.__ONEKNIFE_E2E__;[\s\S]{0,900}api\.modules\.main\.restartFrame\(\);[\s\S]{0,900}localStorage\.setItem\(key, JSON\.stringify\(save\)\);[\s\S]{0,900}document\.body\.removeAttribute\("tabindex"\);/
  );
  // 转换后立即再冻结主循环，后续复用场景 reset/打开/长按不再逐帧画世界。
  assert.match(
    src,
    /await enterBaselineFixture\(page\);\s*\n\s*sharedPage = page;\s*\n\s*\/\/ 转换时重启的主循环[\s\S]{0,120}await freezeGameLoop\(page\);/
  );
});

test("顺序档门禁再提速：页内助手一次装配、条件长按、去重复可见等待（0.11.530）", () => {
  // 0.11.530：0.11.529 剖面里 coverSample 单占一次 evaluate（44ms）且每场景/每站反复注入
  // MARK_FOCUSABLES / DOM_DISABLED_KEYS / HUD_SIGNATURE；现合并为页级一次 ensureOrderHelpers，
  // title 分支、新开基线页、recordTabOrder 入口三处按页幂等装配。
  assert.match(src, /async function ensureOrderHelpers\(page\) \{/);
  assert.match(src, /if \(ORDER_ONLY\) await ensureOrderHelpers\(page\);\s*\n\s*return page;/);
  assert.match(src, /if \(ORDER_ONLY\) await ensureOrderHelpers\(page\);\s*\n\s*\/\/ 0\.11\.516：这里原来是一句固定/);
  assert.match(
    src,
    /async function recordTabOrder\(page, \{ premarked = false \} = \{\}\) \{\s*\n\s*const steps = \[\];[\s\S]{0,400}?await ensureOrderHelpers\(page\);/
  );
  // 读档转基线不再单独塞 COVER_SAMPLE（原先卡在读档关键路径上）。
  assert.equal(/await page\.evaluate\(`window\.__focusCoverSample = \$\{COVER_SAMPLE\.toString\(\)\};`\);/.test(src), false);

  // HUD 稳定窗：占位图消费 + 确认清空合并为同一次 waitForFunction；签名函数用页内预注入版，不再每 tick new Function 重编译。
  assert.match(
    src,
    /for \(const attr of \["data-status-src", "data-ui-src"\]\) \{[\s\S]{0,500}?return !document\.querySelector\("img\[data-ui-src\], img\[data-status-src\]"\);/
  );
  assert.equal(/await page\.evaluate\(\(\) => \{\s*\n\s*for \(const attr of \["data-status-src", "data-ui-src"\]\)/.test(src), false);
  assert.match(
    src,
    /const signature = window\.__focusHudSignature \? window\.__focusHudSignature\(\) : new Function\(`return \(\$\{signatureSource\}\)\(\)`\)\(\);/
  );

  // 开浮层点击：顺序档用 force:true 跳过 Playwright 可操作性稳定帧（仍发真实鼠标事件），截图型保持默认。
  assert.match(
    src,
    /async function clickLayerButton\(page, selector\) \{\s*\n\s*if \(ORDER_ONLY\) await page\.click\(selector, \{ force: true \}\);\s*\n\s*else await page\.click\(selector\);/
  );
  assert.equal((src.match(/await clickLayerButton\(page, /g) || []).length, 6);
  // settleFocusTrap 已同时等「浮层可见 + 焦点入层」，顺序档不再先单等一次可见（截图型保留）。
  assert.equal((src.match(/if \(!ORDER_ONLY\) await page\.waitForFunction/g) || []).length >= 8, true);
  assert.match(
    src,
    /if \(!ORDER_ONLY\) await page\.waitForFunction\(\(\) => !document\.getElementById\("pauseOverlay"\)\?\.classList\.contains\("hidden"\), null, \{ timeout: 8000 \}\);\s*\n\s*await settleFocusTrap\(page, "#pauseOverlay", \{ fallbackMs: 80 \}\);/
  );
});

test("顺序档门禁再提速：CDP 直驱 Tab、页内快照合并、HUD 懒包预载与短轮询（0.11.531）", () => {
  // 0.11.531：真实 Tab 直接从 CDP Input.dispatchKeyEvent 发（与 Playwright 内部同一协议路径），
  // keyUp 与 Runtime.evaluate 并行；Shift+Tab 用 modifiers=8，少发 Shift 键事件。
  assert.match(src, /const HUD_PANEL_PRELOAD = \(\(\) => \{/);
  assert.match(src, /link\.rel = "modulepreload";[\s\S]{0,80}link\.href = href;[\s\S]{0,80}document\.head\.appendChild\(link\);/);
  assert.match(src, /if \(ORDER_ONLY && HUD_PANEL_PRELOAD\) \{/);
  assert.match(src, /async function ensureFocusCdp\(page\) \{[\s\S]{0,160}newCDPSession\(page\)/);
  assert.match(
    src,
    /async function pressTabCdp\(cdp, modifiers = 0\) \{[\s\S]{0,200}Input\.dispatchKeyEvent[\s\S]{0,200}Input\.dispatchKeyEvent/
  );
  assert.match(src, /await pressTabCdp\(cdp, 0\);\s*\n\s*await pressTabCdp\(cdp, 8\);/);
  assert.match(
    src,
    /if \(!ORDER_ONLY\) \{\s*\n\s*await page\.keyboard\.press\("Tab"\);\s*\n\s*await page\.keyboard\.press\("Shift\+Tab"\);/
  );
  // recordTabOrder：CDP 逐站 Tab，先等 rawKeyDown 生效，keyUp 与 Runtime.evaluate 同发只等等价结果。
  assert.match(src, /await cdp\.send\("Input\.dispatchKeyEvent", tabKeyEvent\("rawKeyDown"\)\);/);
  assert.match(
    src,
    /const upP = cdp\.send\("Input\.dispatchKeyEvent", tabKeyEvent\("keyUp"\)\);[\s\S]{0,260}?await cdp\.send\("Runtime\.evaluate", \{[\s\S]{0,160}?await upP;/
  );
  // 场景首尾各合并成一次页内快照（原每场景 6 次往返），premarked 避免重复 MARK_FOCUSABLES。
  assert.match(src, /async function snapshotOrderStart\(page\) \{/);
  assert.match(src, /async function snapshotOrderEnd\(page\) \{/);
  assert.match(src, /if \(!premarked\) await page\.evaluate\("window\.__focusMarkFocusables\(\)"\);/);
  assert.match(src, /const steps = await recordTabOrder\(page, \{ premarked: true \}\);/);
  // resetSharedScene：还原 rAF 与开层检测合并；滚动归零 + 清 seen + 摘长锋合并；无开层/未暂停时跳过等待。
  assert.match(src, /const state = await page\.evaluate\(\(\) => \{[\s\S]{0,600}?hasOpenLayer[\s\S]{0,900}?const paused = Boolean/);
  assert.match(src, /if \(state\.hasOpenLayer \|\| state\.paused\) \{/);
  assert.match(
    src,
    /window\.scrollTo\(0, 0\);\s*\n\s*for \(const el of document\.querySelectorAll\("\*"\)\) \{[\s\S]{0,600}?delete el\.__focusAuditSeen;[\s\S]{0,400}?if \(keepBladeFlag\) return;/
  );
  // ensureFocusBlade 单次 evaluate 幂等塞入。
  assert.match(src, /const inserted = await page\.evaluate\(\(blade\) => \{/);
  assert.match(src, /if \(state\.inventory\?\.some\(\(item\) => item\.id === blade\.id\)\) return false;/);
  // 短轮询只对顺序档生效；截图型保留原 polling/稳定窗口径。
  assert.match(src, /dataset\.hudPanels === "1", null, \{ timeout: 8000, polling: ORDER_ONLY \? 4 : "raf" \}/);
  assert.match(
    src,
    /\{ signatureSource: HUD_SIGNATURE\.toString\(\), minStableMs: HUD_STABLE_MS \},\s*\n\s*\{ timeout: 10000, polling: ORDER_ONLY \? 4 : "raf" \}/
  );
  assert.equal(
    (
      src.match(
        /document\.getElementById\("itemSheet"\)\?\.style\.display === "flex", null, \{ timeout: 3000, polling: ORDER_ONLY \? 4 : "raf" \}\)\.catch/g
      ) || []
    ).length,
    2
  );
  // 0.11.531：长按前等 content-visibility:auto 展开后的命中点落回背包格，消除 320×480 偶发长按落空。
  assert.match(src, /async function prepareLongPressSlot\(page, slot\) \{/);
  assert.match(
    src,
    /const hit = document\.elementFromPoint\(rect\.x \+ rect\.width \/ 2, rect\.y \+ rect\.height \/ 2\);\s*\n\s*return Boolean\(hit && \(hit === el \|\| el\.contains\(hit\)\)\);/
  );
  assert.equal((src.match(/await prepareLongPressSlot\(page, /g) || []).length, 2);
});
