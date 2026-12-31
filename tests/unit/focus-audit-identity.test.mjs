// 0.11.497：`qa:order` 量具的「站点判据」契约。
// 背景：旧口径用 path 去重判焦点环回到起点，而同一容器里的兄弟按钮 path 完全一样
// （设置面板 3 个缩放档位、12 个键位、图鉴 10 个章节），走到第 2 个兄弟就被当环路截断：
// 设置面板 DOM 里 17 个可聚焦元素只报 1 站，图鉴 12 个只报 2 站，站点数因此不可信。
// 这里把「元素身份判环路 / key 按 DOM 顺序定死 / 漏站进严格判据 / 命中祖先不算遮挡」四条钉死。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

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
  assert.match(src, /\["title", "hud", "pause", "shop", "pause-skill", "shop-skill", "shop-settings", "shop-bestiary", "abyss-choice", "item-sheet"/);
  // 两条场景都要单开 context：它们的夹具多塞了一件可装备件，同 context 会被先注册的存档覆盖。
  assert.match(src, /scene === "abyss-choice" \|\| scene === "item-sheet" \|\| scene === "pause-sheet"/);
  // 量不到 ≠ 判红：SKIP 前缀要走跳过分支，不能把整轮跑成异常退出。
  assert.match(src, /message\.startsWith\("SKIP:"\)/);
  assert.equal(pkg.scripts?.["qa:order:land"], "ORDER_STRICT=1 ORDER_VIEWPORT=844x390 node tools/focus-audit.cjs --order");
  assert.equal(pkg.scripts?.["qa:order:tall"], "ORDER_STRICT=1 ORDER_VIEWPORT=390x844 node tools/focus-audit.cjs --order");
});

test("严格判据包含漏站与遮挡，且命中祖先不算遮挡", () => {
  assert.match(src, /missCount === 0/);
  assert.match(src, /hit\.contains\(el\)/);
  assert.match(src, /gridWraps\.push/);
});
