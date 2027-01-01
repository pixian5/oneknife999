// 0.8.58 回归：无尽深层 HUD 与按 T 锁层。
// 旧实现把深层当成“第 0/100 关”，清层后目标卡仍显示“百图征途已通关”，
// 且非首领层可以连续按 T 跳过普通怪。本用例同时守住文案与入口门禁。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { gotoWithSave, reseedAndReload } = require("./seed-save.cjs");
const { waitForDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const SAVE_KEY = "oneknife999-prototype-save-v4";
const SAVE_PATH = path.join(__dirname, "..", "saves", "taoist-100-complete.json");

function abyssSave(completed = false) {
  const save = JSON.parse(fs.readFileSync(SAVE_PATH, "utf8"));
  save.currentMapId = "abyss-F2";
  save.abyssFloor = 2;
  save.abyssBest = 2;
  save.player.x = 240;
  save.player.y = 705;
  save.mapProgress = save.mapProgress || {};
  save.mapProgress["abyss-F2"] = {
    kills: completed ? 5 : 0,
    need: 5,
    bossDefeated: completed,
    completed,
    rewardClaimed: false,
    completionAnnounced: false,
    resourceClaimed: false,
    siteClaimed: false,
    killAnnounced: completed
  };
  return save;
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    await gotoWithSave(page, BASE_URL, SAVE_KEY, abyssSave(false));
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot()?.currentMapId === "abyss-F2");
    // HUD 是首帧后的懒包；等区域导航真正写成深层文案再断言，避免读到 index.html 的默认占位。
    await page.waitForFunction(() => document.querySelector(".region-tip")?.textContent.includes("第 2 层"), null, { timeout: 8000 });
    // 0.11.521：任务链渲染下沉到懒包 render-hud-panels.js，同样等标题真正写成深层文案再断言。
    await page.waitForFunction(() => document.querySelector("#questChainTitle")?.textContent.includes("无尽深层"), null, { timeout: 8000 });

    const hud = await page.evaluate(() => ({
      region: document.querySelector(".region-tip")?.textContent,
      objective: document.querySelector("#mapObjectiveTitle")?.textContent,
      description: document.querySelector("#questDescription")?.textContent,
      tag: document.querySelector("#questTag")?.textContent,
      chain: document.querySelector("#questChainTitle")?.textContent
    }));
    assert.equal(hud.region, "第 2 层 / 最深 2 层", `深层区域导航错误：${hud.region}`);
    assert.equal(hud.objective, "清剿区域怪物", `深层目标标题错误：${hud.objective}`);
    assert.ok(!hud.description.includes("玄烬帝尊"), `深层任务描述复用了终局文案：${hud.description}`);
    assert.equal(hud.tag, "进行中", `深层未完成标签错误：${hud.tag}`);
    assert.equal(hud.chain, "无尽深层 · 第 2 层", `深层任务链标题错误：${hud.chain}`);

    // 0.8.60：本层 completion 为 true 时，已死首领不能倒计时复活。
    // 在未完成档上临时改 completed，跑一次 updateEntities 后恢复，避免污染后续门禁测试。
    const respawn = await page.evaluate(async () => {
      const runtime = window.__ONEKNIFE_E2E__.modules.runtime;
      const main = window.__ONEKNIFE_E2E__.modules.main;
      const progress = runtime.mapProgress();
      const oldCompleted = progress.completed;
      const boss = runtime.state.entities.find((entity) => entity.boss);
      if (!boss) return { skipped: true };
      const oldKills = progress.kills;
      const oldBoss = progress.bossDefeated;
      progress.kills = progress.need;
      progress.bossDefeated = true;
      boss.alive = false;
      boss.respawn = 0.1;
      main.updateEntities(0.2);
      const aliveAfterTick = boss.alive;
      const residualAlive = runtime.state.entities.filter((entity) => !entity.friendly && !entity.npc && entity.alive).length;
      progress.kills = oldKills;
      progress.bossDefeated = oldBoss;
      progress.completed = oldCompleted;
      boss.alive = true;
      boss.hp = boss.maxHp;
      boss.respawn = 0;
      return { skipped: false, alive: aliveAfterTick, residualAlive };
    });
    assert.equal(respawn.skipped, false, "深层测试层没有首领实体");
    assert.equal(respawn.alive, false, "已通关深层首领仍然复活");
    assert.equal(respawn.residualAlive, 0, `已通关深层仍残留 ${respawn.residualAlive} 只敌怪`);

    await page.keyboard.press("t");
    await page.waitForTimeout(220);
    const blocked = await page.evaluate(() => ({
      map: window.__ONEKNIFE_E2E__.snapshot()?.currentMapId,
      toast: document.querySelector("#toast")?.textContent
    }));
    assert.equal(blocked.map, "abyss-F2", "未完成本层却能按 T 跳层");
    assert.ok(blocked.toast.includes("尚未完成"), `锁层提示缺失：${blocked.toast}`);

    // 0.8.59：持久化必须保留“当前深层”进度，刷新后不能回到 0/5。
    const persisted = await page.evaluate(async () => {
      const runtime = window.__ONEKNIFE_E2E__.modules.runtime;
      const persist = window.__ONEKNIFE_E2E__.modules.persist;
      const progress = runtime.mapProgress();
      progress.kills = progress.need;
      progress.bossDefeated = true;
      progress.completed = true;
      persist.persistGame();
      return JSON.parse(localStorage.getItem("oneknife999-prototype-save-v4")).mapProgress;
    });
    assert.equal(persisted["abyss-F2"]?.completed, true, "当前深层进度没有写入存档");
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot()?.currentMapId === "abyss-F2");
    await page.waitForTimeout(180);
    const afterReload = await page.evaluate(() => window.__ONEKNIFE_E2E__.snapshot()?.progress["abyss-F2"]);
    assert.equal(afterReload?.completed, true, "刷新后当前深层进度丢失");

    await reseedAndReload(page, SAVE_KEY, abyssSave(true));
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot()?.currentMapId === "abyss-F2");
    // 等 HUD 懒包把“已通关”状态写进首领卡与目标卡，而不是读 180ms 时的旧 DOM。
    await page.waitForFunction(() => document.querySelector("#bossAlert")?.classList.contains("hidden"), null, { timeout: 8000 });
    // 0.8.60：已通关深层读档后不应再生成任何敌怪。
    const cleared = await page.evaluate(() => ({
      title: document.querySelector("#mapObjectiveTitle")?.textContent,
      text: document.querySelector("#mapObjectiveText")?.textContent,
      tag: document.querySelector("#questTag")?.textContent,
      dynamics: document.querySelector("#mapDynamics")?.textContent,
      reward: document.querySelector("#questReward")?.textContent,
      target: document.querySelector("#targetText")?.textContent,
      targetHint: document.querySelector("#targetHint")?.textContent,
      regionList: document.querySelector("#regionList")?.textContent,
      questChainList: document.querySelector("#questChainList")?.textContent,
      bossAlertHidden: document.querySelector("#bossAlert")?.classList.contains("hidden")
    }));
    assert.equal(cleared.title, "深入第 3 层", `清层后目标标题错误：${cleared.title}`);
    assert.ok(cleared.text.includes("第 2 层目标已完成"), `清层后目标描述错误：${cleared.text}`);
    assert.ok(cleared.text.includes("不再重生"), `清层后未说明怪物不再重生：${cleared.text}`);
    assert.equal(cleared.tag, "本层已通关", `清层后关卡标签错误：${cleared.tag}`);
    // 0.8.67：清层后左下目标栏必须切到“本层已通关 / 深入下一层”，不能继续提示找怪。
    // 0.11.63：文案里补了「目标卡或按 T」——触屏没有 T，同一个按钮在目标卡上。
    assert.equal(cleared.target, "本层已通关", `清层后左下目标栏错误：${cleared.target}`);
    assert.equal(cleared.targetHint, "深入第 3 层（卡/按T）", `清层后左下目标提示错误：${cleared.targetHint}`);
    // 0.11.64：触屏端没有 T 键，深层所有 HUD 位置都必须同时给「卡」，不能再只写「按 T 深入」。
    for (const [label, text] of [
      ["目标卡动态栏", cleared.dynamics],
      ["区域导航", cleared.regionList],
      ["任务链", cleared.questChainList]
    ]) {
      assert.ok(String(text || "").includes("卡/按T"), `深层 ${label} 仍未给出目标卡入口：${text}`);
      assert.ok(!/按 T/.test(String(text || "")), `深层 ${label} 仍在只写键盘键位：${text}`);
    }
    assert.ok(!cleared.dynamics.includes("100/100 通关"), `深层错误显示百图通关：${cleared.dynamics}`);
    assert.ok(cleared.dynamics.includes("不再重生"), `清层后动态栏仍在倒计时重生：${cleared.dynamics}`);
    assert.ok(!cleared.reward.includes("60 金币"), `深层错误显示主线固定通关奖励：${cleared.reward}`);
    assert.equal(cleared.bossAlertHidden, true, `清层读档后首领情报卡未收起`);

    const hostiles = await page.evaluate(() =>
      window.__ONEKNIFE_E2E__
        .snapshot()
        .entities.filter((entity) => !entity.friendly && !entity.npc)
        .map((entity) => entity.name)
    );
    assert.deepEqual(hostiles, [], `已通关深层仍生成敌怪：${hostiles.join("、")}`);

    await page.keyboard.press("t");
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot()?.currentMapId === "abyss-F3");
    assert.deepEqual(errors, [], "深层 HUD 测试期间页面异常");

    // 0.8.60：第 10 层里程碑文案与深层专属奖励说明。
    const milestoneSave = abyssSave(true);
    milestoneSave.currentMapId = "abyss-F10";
    milestoneSave.abyssFloor = 10;
    milestoneSave.abyssBest = 10;
    milestoneSave.mapProgress["abyss-F10"] = { ...milestoneSave.mapProgress["abyss-F2"] };
    await reseedAndReload(page, SAVE_KEY, milestoneSave);
    await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot()?.currentMapId === "abyss-F10");
    // 0.11.107：这里原先固定 waitForTimeout(180) 等 HUD 懒包写 DOM，宿主机一忙就抓到上一档的
    // 「走出口切换」（0.11.107 全量 UI 首跑 abyss-hud 偶发红根因）。改成条件等待里程碑区域文案落地。
    // 0.11.317：区域导航第三格从「最深纪录 + 里程碑提示」改成「离开深层」，
    // 里程碑提示不再在导航里重复（清层时 abyss-pace 会播报、目标卡写着「里程碑已达成」）。
    await page.waitForFunction(() => document.querySelector(".region-tip")?.textContent === "第 10 层 / 最深 10 层", null, {
      timeout: 8000
    });
    const milestone = await page.evaluate(() => ({
      region: document.querySelector(".region-tip")?.textContent,
      nodes: document.querySelector("#regionList")?.textContent,
      text: document.querySelector("#mapObjectiveText")?.textContent,
      reward: document.querySelector("#questReward")?.textContent
    }));
    assert.equal(milestone.region, "第 10 层 / 最深 10 层", `里程碑区域文案错误：${milestone.region}`);
    assert.ok(milestone.nodes.includes("最深纪录 F10 保留"), `最深纪录不该丢：${milestone.nodes}`);
    assert.ok(milestone.nodes.includes("离开深层"), `深层导航缺「离开深层」入口：${milestone.nodes}`);
    assert.ok(milestone.text.includes("里程碑已达成"), `里程碑目标描述错误：${milestone.text}`);
    assert.ok(!milestone.reward.includes("60 金币"), `里程碑仍在显示主线奖励：${milestone.reward}`);

    // 0.11.275：里程碑 toast 改由懒包 abyss-pace.js 拼（主包只传 log/toast 回调），
    // 动态 import 落定前 toast 还是上一条，必须等文案而不是同步读。
    await page.evaluate(async () => {
      const runtime = window.__ONEKNIFE_E2E__.modules.runtime;
      const main = window.__ONEKNIFE_E2E__.modules.main;
      runtime.mapProgress().completionAnnounced = false;
      main.checkMapCompletion();
    });
    await page
      .waitForFunction(() => /深层里程碑/.test(document.querySelector("#toast")?.textContent || ""), null, { timeout: 6000 })
      .catch(() => {});
    const milestoneToast = await page.evaluate(() => document.querySelector("#toast")?.textContent || "");
    assert.ok(milestoneToast.includes("深层里程碑"), `第 10 层里程碑没有播报：${milestoneToast}`);

    // 0.11.292：里程碑日志要报出「最卡的一层」——同层死 ≥2 次才算卡。
    // 这里在 F10 里程碑重播前灌一批死亡上下文（F7 死 3 次、F9 死 1 次），只该报 F7。
    const stuckLog = await page.evaluate(async () => {
      const runtime = window.__ONEKNIFE_E2E__.modules.runtime;
      const main = window.__ONEKNIFE_E2E__.modules.main;
      runtime.state.diagnostics ||= { deaths: [] };
      runtime.state.diagnostics.deaths.push(
        { mapId: "abyss-F7", killer: "毒蛛", poison: 0 },
        { mapId: "abyss-F7", killer: "毒蛛", poison: 0 },
        { mapId: "abyss-F7", killer: "毒蛛", poison: 0 },
        { mapId: "abyss-F9", killer: "毒蛛", poison: 0 }
      );
      runtime.mapProgress().completionAnnounced = false;
      main.checkMapCompletion();
      const t0 = Date.now();
      while (Date.now() - t0 < 6000) {
        const logs = window.__ONEKNIFE_E2E__.snapshot().logs || [];
        // 只认**带卡层**的那条：上一轮里程碑日志也在列表里（没有卡层），不能被它命中
        const hit = logs.find((message) => String(message).includes("深层里程碑") && String(message).includes("最卡"));
        if (hit) return { hit, logs };
        // eslint-disable-next-line no-await-in-loop
        await new Promise((resolve) => setTimeout(resolve, 60));
      }
      return { hit: "", logs: window.__ONEKNIFE_E2E__.snapshot().logs || [] };
    });
    assert.match(
      String(stuckLog.hit || ""),
      /最卡 F7（死 3 次）/,
      `里程碑日志没报出最卡的一层（F7 死 3 次、F9 死 1 次）：${JSON.stringify(stuckLog.logs)}`
    );
    assert.ok(!String(stuckLog.hit).includes("F9"), `只死 1 次的层不该写成卡层：${stuckLog.hit}`);

    // 0.11.293：卡层要跨行程——真死一次，`player.abyssDeathLog` 里 F10 的条数必须 +1（diagnostics 换图就重置，只有 player 落盘）。
    // 0.11.296：两层嵌套表（abyssFloorDeaths / abyssFloorKillers）合并为扁平数组 [层号, 怪名]，省首屏字节。
    const tally = await page.evaluate(async () => {
      const api = window.__ONEKNIFE_E2E__;
      const runtime = api.modules.runtime;
      const main = api.modules.main;
      const read = () =>
        (Array.isArray(runtime.state.player.abyssDeathLog) ? runtime.state.player.abyssDeathLog : []).filter(
          (row) => Number(row?.[0]) === 10
        ).length;
      const before = read();
      runtime.state.player.lastKiller = "毒蛛";
      runtime.state.player.poison = 0;
      runtime.state.player.hp = 0;
      // 0.11.318：原来靠「每 80ms 把 hp 压回 0、等主循环发现死亡」来制造一次真死，串跑时偶发红
      // （2026-12-25 全量第 04 条：12s 内 after 仍是 0）。深层有回血/余烬护体/暂停态三种可能
      // 让主循环这一帧看不到 hp<=0，压制法永远赌不到那一帧。改为直接调导出的 die()——
      // 它才是真正的死亡收口（写 abyssDeathLog、掉装备、回城都在这条路上），不必赌帧。
      main.die();
      return { before, after: read(), mapId: runtime.state.currentMapId };
    });
    assert.equal(tally.after, tally.before + 1, `深层死亡应累计到 abyssDeathLog：${JSON.stringify(tally)}`);
    // 0.11.294：同一次死亡还要记「这层死在谁手里」——lastKiller 是「毒蛛」，该层必须有一条「毒蛛」
    const killerTally = await page.evaluate(() => {
      const p = window.__ONEKNIFE_E2E__.modules.runtime.state.player;
      const names = (Array.isArray(p.abyssDeathLog) ? p.abyssDeathLog : [])
        .filter((row) => Number(row?.[0]) === 10)
        .map((row) => String(row?.[1] || ""));
      return { names };
    });
    assert.ok(killerTally.names.length, `深层死亡应记卡层死因：${JSON.stringify(killerTally)}`);
    assert.ok(killerTally.names.includes("毒蛛"), `该层应记下 lastKiller「毒蛛」：${JSON.stringify(killerTally.names)}`);

    // 0.8.58 深层 HUD 在窄屏同样不能把页面撑出纵向滚动条。
    const mobile = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const mobilePage = await mobile.newPage();
    const mobileErrors = [];
    mobilePage.on("pageerror", (error) => mobileErrors.push(error.message));
    await gotoWithSave(mobilePage, BASE_URL, SAVE_KEY, abyssSave(false));
    await mobilePage.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot()?.currentMapId === "abyss-F2", null, { timeout: 30000 });
    // 0.10.63：原 180ms 兼作等 deferred CSS；改等样式表、哨兵与两帧几何稳定。
    await waitForDeferredCss(mobilePage);
    // 0.11.190：深层区域导航由 HUD 懒包渲染，等首帧 HUD 写进来再读；
    // 直接读会拿到 index.html 的占位文案「走出口切换」（冷启动机器上偶发）。
    await mobilePage
      .waitForFunction(() => /第 2 层/.test(document.querySelector(".region-tip")?.textContent || ""), null, {
        timeout: 15000
      })
      .catch(() => {});
    const mobileLayout = await mobilePage.evaluate(() => ({
      region: document.querySelector(".region-tip")?.textContent,
      scrollHeight: document.documentElement.scrollHeight,
      clientHeight: document.documentElement.clientHeight
    }));
    assert.equal(mobileLayout.region, "第 2 层 / 最深 2 层", "窄屏深层区域导航错误");
    assert.ok(
      mobileLayout.scrollHeight <= mobileLayout.clientHeight + 1,
      `窄屏深层 HUD 撑出滚动条：${mobileLayout.scrollHeight} > ${mobileLayout.clientHeight}`
    );
    assert.deepEqual(mobileErrors, [], "窄屏深层 HUD 页面异常");
    await mobile.close();
    process.stdout.write("UI abyss HUD/gate: PASS\n");
  } finally {
    await context.close();
    await browser.close();
  }
})();
