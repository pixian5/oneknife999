// 0.11.266：e2e 探针桥从 main.js 迁出，改为只在 TEST_MODE 下顶层 await 动态 import 的懒包。
// 目的：首屏预算只剩 ~240B，桥本身在 br 后仍占约 1.2KB；正式包 TEST_MODE 恒为 false，
// 永不请求该文件，玩家侧省下这块字节，后续主包功能才有空间。
// 硬约束：本文件不得 import 任何模块——懒包 import 主包会拆出共用 chunk，build-bundles 会直接报错。
// 所有依赖由 main.js 的 install(deps) 注入；可变绑定（state / pendingTravel / enhanceRollOverride）
// 以 getter / setter 形式传入，避免建桥时捕获 null。
export function installE2EBridge(deps) {
  const stateOf = deps.state;
  const travelOf = deps.travel;
  const enhanceRoll = deps.enhanceRoll;
  const potions = deps.potions;
  const {
    traceEvents,
    spriteCacheStats,
    clearTraceEvents,
    loadMap,
    doTravel,
    setPaused,
    pauseState,
    castSkill,
    renderAll,
    normalAttack,
    usePotion,
    mapsLoaded,
    mapsStats,
    loadMaps,
    activeMap,
    mapProgress,
    spriteHeight,
    getCamera,
    getViewScale,
    worldView,
    persistGame,
    updateEntities,
    checkMapCompletion,
    defeat,
    die,
    advanceGuide,
    spawnDrop,
    applyParalysis,
    enhanceItem,
    salvageItem,
    getViewZoom,
    loadGame,
    loadRender,
    restartFrame,
    activeHero,
    MAP_CLEAR_RULES,
    playerMaxHp,
    equipmentSlotCount,
    normalizeSkillSlots,
    isParalyzed,
    dumpLogs,
    frameStats,
    frameStatsReset,
    logsText,
    logStats,
    clearLogs,
    loggerConfig,
    configureLogger
  } = deps;
  window.__ONEKNIFE_E2E__ = {
    // 0.10.27：给弱网测量一个零 JSON 开销的“场上已有实体”探针，避免轮询快照带来的 200ms 量化误差。
    hasGameplay: () => Boolean(stateOf()?.entities?.length),
    // 0.8.8：结构化事件时间线（击杀/掉落/升级/通关/存档等），供流程级断言使用。
    timeline: (limit = 300) => traceEvents(limit),
    // 0.8.41：贴图缓存占用探针，回归时核对「连跑多关内存不涨」
    spriteStats: () => spriteCacheStats(),
    // 0.11.432：主线程每帧工作量（update+render 的 performance.now 差），与宿主 vsync 无关。
    frameStats: () => frameStats(),
    frameStatsReset: () => frameStatsReset(),
    clearTimeline: () => clearTraceEvents(),
    // 0.8.76：真实战斗回归需要在地图切换 / 暂停 / 施法之间调用生产函数。
    // 只挂在 TEST_MODE 下，正式构建不暴露；测试直接复用页面已载入的模块实例，
    // 不再二次 import（macOS Chrome 上动态 import 偶发拿不到已缓存的模块图）。
    // 0.11.178：难度面板用例要断言「面板打开时世界确实暂停」，补一个只读 getter。
    testApi: {
      loadMap,
      // 0.11.301：换图丢宝提示挂在「走出口」这条真实入口（doTravel）上，直接 loadMap 测不到，
      // 这里透出生产函数本身（不是再造一个替身），断言才落在线上同一条路径。
      travel: doTravel,
      setPaused,
      paused: () => pauseState.paused,
      castSkill,
      renderAll,
      state: stateOf,
      // 0.11.195：仅 e2e——驱动一次真实普攻。反伤口径（道士远程不吃近战反伤）没法靠点画布稳定复现，
      // 直接调生产 normalAttack()，索敌与射程判断全走线上同一套逻辑。
      normalAttack: () => {
        const state = stateOf();
        normalAttack();
        return state.player.attackTimer;
      },
      // 0.11.198：仅 e2e——驱动一次真实喝药，用来量「灰烬后段药水回复减半」的实际回血。
      usePotion: () => {
        const state = stateOf();
        usePotion();
        return Math.round(state.player.hp);
      }
    },
    // 0.10.26：首屏改为 main.js + vendor.js 后，测试不能再 import("/src/runtime.js")，
    // 否则拿到的是第二份模块实例，断言会与游戏状态脱节。这里只透出回归实际用到的成员，
    // 仍受 TEST_MODE 门禁保护，正式包不暴露。
    // 0.10.27：懒地图的可观测面。冷启动脚本在职业卡出现时读 ready，
    // 必须为 false；点击职业后才允许为 true。
    maps: {
      get ready() {
        return mapsLoaded();
      },
      stats: () => mapsStats(),
      load: () => loadMaps()
    },
    modules: {
      // 0.10.26：state 是模块级可变绑定，打包后必须用 getter 暴露；
      // 若写成 { state }，对象属性会在建桥时捕获 null，之后 setState() 不会同步。
      runtime: {
        get state() {
          return stateOf();
        },
        activeMap,
        mapProgress
      },
      render: { renderAll, spriteHeight, getCamera, getViewScale, worldView },
      persist: { persistGame },
      // 0.11.318：die 也透出——「真死一次」的用例不该靠压血赌主循环那一帧（见 ui-abyss-hud-gate）。
      // 0.11.528：顺序档焦点门禁在 title 页内读档转基线页（复用同一张已启动页，不再重开整页）；
      // 只透出生产 loadGame / loadRender，测试不另造状态机。
      main: { updateEntities, checkMapCompletion, defeat, die, loadGame, loadRender, restartFrame },
      // 0.11.87：引导推进只有 export 函数，测试拿不到同一个模块实例
      // （0.10.26 记过：动态 import 会拿到第二份，影响大）。这里直接透出生产函数，
      // 让「1–3 步静默、99 步必弹」可以在真实流程里闭环验证，而不是只靠源码字符串断言。
      guide: { advance: advanceGuide }
    },
    // 0.8.13：仅 e2e 使用——对指定实体直接扣血，用于验证精英死亡词缀（分裂 / 毒爆）。
    // 走 defeat() 的完整死亡流程，但不经过玩家伤害公式，测试才能精确控制击杀时机。
    strike: (id, damage = 99999) => {
      const state = stateOf();
      const target = state.entities.find((entity) => entity.id === id);
      if (!target || !target.alive) return false;
      target.hp = Math.max(0, target.hp - Math.max(1, Number(damage) || 1));
      if (target.hp <= 0) defeat(target);
      return true;
    },
    // 0.11.194：仅 e2e 使用——按当前难度生成一件地面掉落，用来验证「灰烬档掉落会带专属词缀」。
    // 直接复用生产 spawnDrop，不另写一套抽样逻辑，否则测的是测试代码而不是线上代码。
    spawnDrop: (roll = 0) => {
      const state = stateOf();
      spawnDrop(state.player, roll);
      return state.drops.length;
    },
    // 0.10.91：仅 e2e 使用——给目标挂麻痹，验证停走/停手/醒来恢复；
    // 雷狱已接入正式技能；这个入口仅用于 e2e 直接验证麻痹底层，正式包不暴露。
    paralyzeTarget: (id, seconds = 1) => {
      const state = stateOf();
      const target = state.entities.find((entity) => entity.id === id);
      if (!target || !target.alive) return 0;
      return applyParalysis(target, seconds, "e2e");
    },
    // 0.11.153：仅 e2e——注入强化骰子与直接调用强化。
    // 传 0~1 固定点数，传 null 恢复真实 Math.random；正式包不暴露。
    setEnhanceRoll: (value) => {
      return enhanceRoll(typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1 ? value : null);
    },
    enhance: (slotKey) => enhanceItem(slotKey),
    // 0.11.155：仅 e2e——直接调用拆解，验证返还与拒绝分支（UI 点击另有用例）。
    salvage: (itemId) => salvageItem(itemId),
    // 0.10.86：地图目录只在测试时用，拆懒包；evaluate 会自动等待 Promise。
    catalog: () => import("./e2e-catalog.js").then((module) => module.catalog()),
    // 相机 / 视口 / 职业基础数据：e2e 直接读取游戏侧几何，替代测试内镜像实现。
    meta: () => ({
      viewScale: getViewScale(),
      viewZoom: getViewZoom(),
      paused: pauseState.paused,
      camera: getCamera(),
      heroBaseHp: activeHero().hp,
      attackRange: activeHero().range
    }),
    snapshot: () => {
      const state = stateOf();
      return state
        ? JSON.parse(
            JSON.stringify({
              currentMapId: state.currentMapId,
              stageNumber: MAP_CLEAR_RULES[state.currentMapId].stageNumber,
              // 0.8.69：把当前图的战术点（篝火 / 补给箱 / 路标）暴露给只读探针。
              // run_abyss 据此真实走到秘藏补给箱并按 F，不再靠硬编码坐标或盲按。
              tacticalPoints: (activeMap().tacticalPoints || []).map((point) => ({
                id: point.id,
                kind: point.kind,
                route: point.route || "main",
                x: point.x,
                y: point.y,
                radius: point.radius,
                name: point.name
              })),
              classId: state.classId,
              travelPrompt: travelOf()?.target ?? null,
              player: {
                x: state.player.x,
                y: state.player.y,
                hp: state.player.hp,
                // 含装备生命加成的真实上限：探针 / e2e 判断「半血」时必须用它，否则会误判。
                maxHp: playerMaxHp(),
                resource: state.player.resource,
                poison: state.player.poison,
                // 0.7.2：致盲诊断字段，浏览器用例据此确认「命中真的写入了停滞效果」。
                blind: state.player.blindTimer || 0,
                blindMissChance: state.player.blindMissChance || 0,
                // 0.7.6：最近伤害来源（诊断字段），难度探针据此统计致死怪分布。
                lastKiller: state.player.lastKiller || null,
                charge: state.player.charge,
                level: state.player.level,
                exp: state.player.exp,
                nextExp: state.player.nextExp,
                potion: state.player.potion,
                potionsUsed: potions(),
                gold: state.player.gold,
                marks: state.player.marks,
                deaths: state.player.deaths || 0,
                sin: state.player.sin || 0,
                skillPoints: state.player.skillPoints || 0,
                skillLevels: normalizeSkillSlots(state.player.skillLevels),
                targetId: state.player.targetId,
                autoAttackId: state.player.autoAttackId || null,
                previewSkill: state.player.previewSkill,
                castWindup: Math.round((state.player.castWindup || 0) * 100) / 100
              },
              inventoryCount: equipmentSlotCount(state.inventory),
              materialKinds: (state.inventory || []).filter((item) => item.slot === "material").length,
              // 0.7.7：地面掉落的位置与槽位（只给测试用）。0.4.4 起装备必须站到 85px 内按 F 才能拾取，
              // 用例需要据此走到掉落点，而不是盲按 F（盲按只会得到「附近没有可拾取物品」）。
              drops: (state.drops || []).map((drop) => ({
                id: drop.id,
                x: drop.x,
                y: drop.y,
                name: drop.name,
                slot: drop.slot || null
              })),
              equipmentIds: Object.fromEntries(
                Object.entries(state.player.equipment || {}).map(([slot, item]) => [slot, item?.id || null])
              ),
              // 骨卫等友军不进入 e2e 快照：测试脚本把快照里的实体都当可攻击怪物，会误锁定友军。
              entities: state.entities
                .filter((entity) => !entity.friendly)
                .map((entity) => ({
                  id: entity.id,
                  // 0.8.13：精英 e2e 需要按名字找同类型的普通怪做生命倍率对照。
                  name: entity.name,
                  x: entity.x,
                  y: entity.y,
                  hp: entity.hp,
                  // 探针 / e2e 需要目标上限计算百分比（此前漏字段会打印 NaN）。
                  maxHp: entity.maxHp,
                  alive: entity.alive,
                  boss: Boolean(entity.boss),
                  npc: Boolean(entity.npc),
                  phase: entity.phase || 0,
                  // 0.6.0：暴露行为配置，e2e / 探针可断言「这只怪确实是冲锋形态、确实带首击减伤」。
                  attackShape: entity.abilities?.attack || "normal",
                  deepTuned: Boolean(entity.deepTuned),
                  passives: (entity.abilities?.passives || []).map((passive) => passive.id),
                  // 0.7.3：亡语也要能被 e2e 观察到，否则 noabideath 的消融没有断言入口。
                  onDeath: entity.abilities?.onDeath || null,
                  // 0.8.13：精英词缀与裂生体标记，供精英 e2e 断言（普通怪为 null / false）。
                  elite: entity.elite
                    ? {
                        affixes: [...entity.elite.affixes],
                        reward: entity.elite.reward,
                        title: entity.elite.title || null,
                        exclusive: Boolean(entity.elite.exclusive)
                      }
                    : null,
                  // 0.10.93：统一控制分级，e2e / 探针直接断言 normal / elite / boss。
                  controlTier: entity.controlTier || null,
                  splitling: Boolean(entity.splitling),
                  shield: entity.shieldValue || 0,
                  // 0.10.91：麻痹只读字段，e2e 据此断言“停走/醒来恢复”。
                  paralyzed: isParalyzed(entity),
                  paralyzedTimer: Math.round((Number(entity.paralyzedTimer) || 0) * 100) / 100
                })),
              hazardsSpawned: state.hazardsSpawned || 0,
              // 0.8.4：危险区引爆 / 命中计数（只读诊断）。命中率高说明躲不掉，命中率低说明刷得太勤。
              hazardStats: { ...(state.hazardStats || { detonated: 0, hit: 0 }) },
              // 0.8.6：承伤来源 / 危险区分型 / 死亡上下文诊断（只读）。
              // 探针据此输出 sources=怪/区/毒 与 hazardKinds=形态命中率，定位「为什么难」。
              diagnostics: state.diagnostics ? JSON.parse(JSON.stringify(state.diagnostics)) : null,
              // 0.8.0：危险区的实时位置与半径。探针据此走位躲红圈；
              // 此前只暴露 hazardsSpawned 计数，探针完全看不到脚下正在倒计时的危险区，
              // 导致「脱手伤害」型关卡（如第 75 关）的数字系统性偏悲观。
              hazards: (state.hazards || [])
                .filter((hazard) => !hazard.snap)
                .map((hazard) => ({ x: hazard.x, y: hazard.y, r: hazard.r, life: hazard.life })),
              progress: state.mapProgress,
              // 0.6.0 P2 终局：难度、图鉴条目数、套装件数、引导步骤。
              difficulty: state.difficulty || "normal",
              bestiaryCount: Object.keys(state.bestiary || {}).length,
              guideStep: state.player.guideStep ?? 99,
              setPieces: Object.values(state.player.equipment || {}).filter((item) => item?.setKey).length,
              logs: state.logs.slice(-6).map((entry) => entry.message)
            })
          )
        : null;
    },
    // 0.8.7：e2e / 探针可直接读取结构化诊断日志，失败时不用再靠截图猜现场。
    logs: (options) => dumpLogs(options),
    logsText: (options) => logsText(options),
    logStats: () => logStats(),
    clearLogs: () => clearLogs(),
    logConfig: () => loggerConfig(),
    configureLog: (options) => configureLogger(options)
  };
}
