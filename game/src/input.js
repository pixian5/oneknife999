import {
  state,
  keys,
  joystick,
  pointer,
  setMoveTarget,
  primaryExit,
  mapProgress,
  keybindCapture,
  activeHero,
  pauseState
} from "./runtime.js";
import {
  canvas,
  canvasPoint,
  showToast,
  objectiveView,
  renderAll,
  renderKeybindPanel,
  spriteHeight,
  getViewZoom,
  setViewZoom
} from "./render-lazy.js";
import { $, distance } from "./util.js";
import { isMuted, toggleMute, unlockAudio } from "./audio.js";
import { loadKeybinds, actionForKey, setKeybind, resetKeybinds } from "./keybinds.js";
import { logThrottled } from "./logger.js";
import { loadMaps, mapsLoaded } from "./maps-store.js";
// 0.8.43：装备格改为两段式强化确认，需要报价与部位中文名。
import { enhanceQuote, EQUIPMENT_SLOTS, EQUIPMENT_SLOT_KEYS, effectiveItemPower } from "./config.js";
import {
  normalAttack,
  collectDrops,
  usePotion,
  oneMoment,
  tryTravel,
  confirmTravel,
  cancelTravel,
  castSkill,
  selectTarget,
  equipItem,
  salvageItem,
  enhanceItem,
  buyGoods,
  reforgeEquipped,
  toggleReforgeLock,
  closeShop,
  upgradeSkill,
  setSummonRune,
  setDifficulty,
  enterAbyss,
  saveGame,
  resetGame,
  exportSave,
  importSave,
  buyMarksGood,
  setPaused,
  togglePause,
  coveredPauseReason
} from "./main.js";

// 《一刀999》输入层：键盘 / 鼠标 / 触屏（虚拟摇杆）与所有 HUD 按钮的事件绑定。

// 0.11.62：「前往出口」按钮与 T 键共用这一段。0.8.55 起出口不再自动触发，
// 触屏端没有 T 就成了「打完一关永远出不去」，目标卡完成态的按钮走同一套判断。
function runTravelAction() {
  // 0.8.31：深层模式下 T 必须进入下一层。此前先判普通出口，而复用的主线地图几乎都有出口，
  // 导致按 T 回到主线下一图、abyssFloor 不变但深层倍率仍在，流程与难度错位。
  if ((state.abyssFloor || 0) > 0) {
    enterAbyss();
    return;
  }
  const exit = primaryExit();
  if (exit) tryTravel(exit);
  else if (mapProgress().completed) {
    // 0.6.0 P2：百图全部通关后，T 改为进入无尽深层下一层。
    enterAbyss();
  } else showToast(objectiveView().text);
}

// 0.11.175：两段式确认（拆解 / 强化）的窗口。原来写死 3 秒，触屏上「先读报价再回手」
// 经常超时，撤销得莫名其妙；放宽到 5 秒仍然强制二次确认，风险不变。
const CONFIRM_WINDOW_MS = 5000;

// 0.11.173：暂停期间的动作被拒时，提示必须说「这一层到底怎么退」。
// 之前是一句放之四海的「游戏已暂停，点击画面或按 Esc 继续」——但商店 / 物品详情暂停时
// 点画布是被拒的（画布 pointerdown 有暂停门），而 Esc 当时也不关商店，玩家只能靠猜 F 或点「关闭」。
const PAUSE_HINTS = {
  manual: "游戏已暂停：点一下画布上的「已暂停」或按 Esc 继续",
  background: "切到后台时已暂停：按 Esc 或点「已暂停」继续",
  settings: "键位设置开着：按 Esc 或点「关闭」回到战斗",
  panel: "面板开着：按 Esc 或点面板上的「关闭」收起继续",
  shop: "商店开着：按 Esc 或按 F（点「关闭」）离店继续",
  sheet: "物品详情开着：按 Esc 或点「关闭」收起继续"
};
function pauseHintFor(reason) {
  return PAUSE_HINTS[reason] || "现在不能操作：先关掉打开的窗口（Esc）";
}
// 0.11.45：技能升级 / 怪物图鉴是“只读弹层”——打开时玩家看列表不能操作角色，
// 按 0.8.45 设置面板的同一口径，打开即暂停、关闭再恢复。否则手机上翻技能列表会被怪贴脸打死。
// 六处开关（按钮、K 键、Esc、两个关闭键、设置入口）统一调这一个派生函数，避免各写一份漏一处。
const READ_PANEL_IDS = ["skillModal", "bestiaryModal", "difficultyModal"];

function readPanelOpen() {
  return READ_PANEL_IDS.some((id) => !$(id).classList.contains("hidden"));
}

function syncReadPanelPause() {
  if (!state) return;
  if (readPanelOpen()) {
    // 已经是手动/后台暂停时不改 reason，免得关闭弹层把玩家的暂停一起解掉。
    if (!pauseState.paused) setPaused(true, "panel");
    return;
  }
  if (pauseState.reason === "panel") setPaused(false);
}
// 从 main.js 拆出：与 main 的循环引用只发生在事件回调里（函数声明提升后绑定安全）。

// 0.8.43：立绘是“脚在实体坐标、身体向上延伸”的画法。只按 radius 判点击时，
// 点头部/胸甲会落到实体坐标上方几十像素，被判成点地走位。这里用一条从脚到
// 身体 62% 高度的竖直胶囊做命中，点击立绘任何部位都能锁定。
function entityClickHit(point, entity) {
  // 立绘脚底在实体坐标下方（普通怪 +0.55×radius，首领 +0.9×radius），
  // 身体从脚底向上画 spriteHeight。胶囊要覆盖到脚、上到头顶，首领取全高。
  const footY = entity.y + entity.radius * (entity.boss ? 0.9 : 0.55);
  const top = footY - spriteHeight(entity) * (entity.boss ? 1 : 0.9);
  const clampedY = Math.min(footY, Math.max(top, point.y));
  return Math.hypot(point.x - entity.x, point.y - clampedY) < entity.radius + 32;
}

// 虚拟摇杆：Pointer Events 同时支持触屏与鼠标；超出半径按比例夹紧，抬手 / 取消立即归零。
// 摇杆只写入 runtime 的 joystick 状态，实际移动仍在 movePlayer 中统一处理。
function setupJoystick() {
  const pad = $("joystickPad");
  const knob = $("joystickKnob");
  const deadZone = 0.15; // 死区：偏移比例小于该值视为静止，避免手指微抖导致角色漂移
  let activePointerId = null;
  const apply = (event) => {
    const rect = pad.getBoundingClientRect();
    const limit = rect.width / 2;
    let dx = event.clientX - (rect.left + rect.width / 2);
    let dy = event.clientY - (rect.top + rect.height / 2);
    const length = Math.hypot(dx, dy);
    if (length > limit) {
      dx = (dx / length) * limit;
      dy = (dy / length) * limit;
    }
    const x = dx / limit;
    const y = dy / limit;
    joystick.x = Math.abs(x) < deadZone ? 0 : x;
    joystick.y = Math.abs(y) < deadZone ? 0 : y;
    joystick.active = true;
    knob.style.transform = `translate(${Math.round(dx)}px, ${Math.round(dy)}px)`;
    pad.classList.add("active");
  };
  const release = (event) => {
    if (event.pointerId !== activePointerId) return;
    activePointerId = null;
    joystick.x = 0;
    joystick.y = 0;
    joystick.active = false;
    knob.style.transform = "translate(0, 0)";
    pad.classList.remove("active");
  };
  pad.addEventListener("pointerdown", (event) => {
    if (activePointerId !== null) return;
    activePointerId = event.pointerId;
    pad.setPointerCapture(event.pointerId);
    apply(event);
    event.preventDefault();
  });
  pad.addEventListener("pointermove", (event) => {
    if (event.pointerId === activePointerId) apply(event);
  });
  pad.addEventListener("pointerup", release);
  pad.addEventListener("pointercancel", release);
}

function refreshMuteLabel() {
  $("muteBtn").textContent = isMuted() ? "静音中" : "音效";
}

// 0.8.45：设置面板的缩放按钮高亮当前档位（localStorage 记住选择）。
function refreshViewZoomButtons() {
  const current = getViewZoom();
  document.querySelectorAll("[data-view-zoom]").forEach((button) => {
    button.classList.toggle("active", Number(button.dataset.viewZoom) === current);
  });
}

export function setupInput() {
  // 先载入玩家自定义键位，保证后续 keydown 查表与 HUD 首帧文案就是最新绑定。
  loadKeybinds();
  // 浏览器自动播放策略：首次真实交互解锁 AudioContext。
  const unlock = () => {
    unlockAudio();
    window.removeEventListener("pointerdown", unlock);
    window.removeEventListener("keydown", unlock);
  };
  window.addEventListener("pointerdown", unlock);
  window.addEventListener("keydown", unlock);
  window.addEventListener("keydown", (event) => {
    const key = event.key.toLowerCase();

    // 改键捕获：设置面板点击某个动作后，下一次按键直接写入该动作（Esc 取消）。
    if (keybindCapture.action) {
      event.preventDefault();
      if (key === "escape") {
        keybindCapture.action = null;
        renderKeybindPanel();
        showToast("已取消改键");
        return;
      }
      const result = setKeybind(keybindCapture.action, key);
      if (!result.ok) {
        // 校验失败保持捕获态，玩家可以直接换一个键重试。
        showToast(result.error);
        return;
      }
      keybindCapture.action = null;
      renderKeybindPanel();
      renderAll();
      showToast(`已绑定：${result.key.toUpperCase()}`);
      return;
    }

    keys[key] = true;
    if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)) event.preventDefault();
    if (key === "escape") {
      cancelTravel();
      $("settingsModal").classList.add("hidden");
      $("skillModal").classList.add("hidden");
      $("bestiaryModal").classList.add("hidden");
      $("difficultyModal").classList.add("hidden");
      // 0.11.173：Esc 也要能离店。商店暂停时点画布是被拒的，之前 Esc 只关三个面板，
      // 结果按了等于没反应（暂停不变量还挡着解冻），玩家只能靠猜 F 或者去点浮层里的「关闭」。
      if (state?.shopOpen) closeShop();
      // 0.8.45：Esc 既关设置也恢复游戏；设置触发的暂停不能把玩家锁在暂停里。
      if (pauseState.paused) setPaused(false);
      syncReadPanelPause();
      renderAll();
    }

    // 0.3.2：动作全部走 keybinds 查表，默认普攻为 X（紧邻 1-5 技能键）。
    const action = actionForKey(key);
    if (!action) return;
    // 0.8.7：按键触发的动作按动作键 250ms 节流记录——「按了没反应」时先看动作有没有派发。
    logThrottled(`key-${action}`, 250, "debug", "input", "action", { action, key });
    // 0.8.31：职业选择页 / 重置后 state 为空，R/T/F 等游戏动作会直接访问空状态而抛 TypeError。
    // 面板类动作（K 技能面板、M 静音、改键）不依赖 state，仍允许使用。
    const panelOnly = action === "skillUpgrade" || action === "mute" || action === "keybind";
    if (!state && !panelOnly) {
      showToast("请先选择职业开始游戏");
      return;
    }
    // 0.11.171：商店打开的暂停（reason=shop）必须放行「交互」——F 是玩家默认的关店键，
    // 拦住它就等于把人锁在店里。其余动作照旧拒绝。
    const shopEscape = pauseState.paused && pauseState.reason === "shop" && action === "pickup";
    // 0.11.174：商店开着时额外放行「喝药」——浮层里买了药就能就地喝一瓶，
    // 不用关店再开店；其余暂停层（手动 / 设置 / 面板 / 详情条 / 后台）仍拒绝喝药。
    const shopPotionEscape = pauseState.paused && pauseState.reason === "shop" && action === "potion";
    // 0.8.45 暂停期间只允许开面板/静音/改键；攻击、技能、药水、拾取、传送全部拒绝。
    if (pauseState.paused && !panelOnly && !shopEscape && !shopPotionEscape) {
      // 0.11.175：reason 可能停在下面那一层（例如商店开着再按 K 打开技能面板），
      // 提示要按「现在真正盖住画面的那一层」说，否则会教玩家去按一个用不上的键。
      showToast(pauseHintFor(coveredPauseReason() || pauseState.reason));
      return;
    }
    if (action === "attack") normalAttack();
    if (action === "potion") usePotion();
    if (action === "pickup") collectDrops();
    if (action === "ultimate") oneMoment();
    if (action === "skillUpgrade") {
      $("skillModal").classList.toggle("hidden");
      syncReadPanelPause();
      renderAll();
    }
    if (action === "travel") runTravelAction();
    if (/^skill[1-6]$/.test(action)) castSkill(Number(action.slice(5)) - 1);
  });
  window.addEventListener("keyup", (event) => {
    keys[event.key.toLowerCase()] = false;
  });
  canvas.addEventListener("pointerdown", (event) => {
    // 0.8.45 暂停遮罩通常已盖住画布；这里再兜一层，避免遮罩点掉后误下走位指令。
    if (pauseState.paused) return;
    pointer.down = true;
    const point = canvasPoint(event);
    // 友军（骨卫）不参与点击锁定，点击其位置视为走位指令。
    // 0.8.43：点击锁定命中区按立绘包围盒放大（原先 radius+22 只有约 30px，
    // 实测点立绘边缘会被判成“点地移动”，玩家会直接走进怪堆）。
    // 0.8.45 修复：普通怪没有 boss 字段，Number(undefined)=NaN 会让排序整段失效，
    // 首领与小怪立绘重叠时会锁到小怪。显式转成 1/0 再排。
    const target = state?.entities
      .filter((entity) => entity.alive && !entity.friendly)
      .sort((a, b) => (b.boss ? 1 : 0) - (a.boss ? 1 : 0))
      .find((entity) => entityClickHit(point, entity));
    if (target) selectTarget(target);
    else {
      // 0.8.47：玩家主动点地面走位，优先于“射程外自动接近”的旧意图。
      if (state?.player) state.player.autoAttackId = null;
      logThrottled("click-move", 200, "debug", "input", "moveOrder", { x: Math.round(point.x), y: Math.round(point.y) });
      setMoveTarget(point);
    }
  });
  canvas.addEventListener("pointerup", () => {
    pointer.down = false;
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!state || pauseState.paused) return;
    const point = canvasPoint(event);
    pointer.x = point.x;
    pointer.y = point.y;
    const hovered = state.entities
      .filter((entity) => entity.alive && !entity.friendly)
      .sort((a, b) => (b.boss ? 1 : 0) - (a.boss ? 1 : 0))
      .find((entity) => entityClickHit(point, entity));
    state.hoveredEntityId = hovered?.id || null;
    // 0.8.43：悬停可锁定目标时给指针手型，让“这里能点”可见。
    canvas.style.cursor = hovered ? "pointer" : "crosshair";
  });
  canvas.addEventListener("pointerleave", () => {
    if (state) state.hoveredEntityId = null;
    canvas.style.cursor = "crosshair";
  });
  // 0.8.49：技能键同理，施法后光标停在技能上时收起说明。
  $("skillBar").addEventListener("pointerdown", (event) => {
    const button = event.target.closest("[data-skill]");
    if (button) button.classList.add("tooltip-suppressed");
  });
  $("skillBar").addEventListener("pointerout", (event) => {
    const button = event.target.closest("[data-skill]");
    if (button && !button.contains(event.relatedTarget)) button.classList.remove("tooltip-suppressed");
  });
  $("skillBar").addEventListener("click", (event) => {
    const button = event.target.closest("[data-skill]");
    if (button) castSkill(Number(button.dataset.skill));
  });
  $("skillBar").addEventListener("pointerover", (event) => {
    const button = event.target.closest("[data-skill]");
    // 0.10.90：空槽按钮是 disabled，不进入技能范围预览，避免读未实现的技能。
    if (button && !button.disabled && state) state.player.previewSkill = Number(button.dataset.skill);
  });
  $("skillBar").addEventListener("pointerleave", () => {
    if (state) state.player.previewSkill = null;
  });
  $("normalAttackBtn").addEventListener("click", normalAttack);
  // 0.3.3 移动端长按普攻：按住按钮持续攻击，只在目标进入普攻距离时触发，
  // 避免距离外每 100ms 重复弹「正在接近」提示。抬手 / 取消立即停止。
  let attackHold = null;
  const stopAttackHold = () => {
    if (attackHold) clearInterval(attackHold);
    attackHold = null;
    $("normalAttackBtn").classList.remove("holding");
  };
  $("normalAttackBtn").addEventListener("pointerdown", (event) => {
    event.preventDefault();
    // 0.8.49：鼠标点普攻后光标通常停在按钮上，悬浮说明会一直挡住目标栏/引导。
    // 点过一次就暂时收起，移出按钮再恢复，避免战斗时视线被挡。
    $("normalAttackBtn").classList.add("tooltip-suppressed");
    if (attackHold) return;
    normalAttack();
    attackHold = setInterval(() => {
      if (!state) return;
      const target = state.entities.find((entity) => entity.id === state.player.targetId && entity.alive);
      if (target && distance(state.player, target) <= activeHero().range) normalAttack();
    }, 100);
    $("normalAttackBtn").classList.add("holding");
  });
  window.addEventListener("pointerup", stopAttackHold);
  window.addEventListener("pointercancel", stopAttackHold);
  $("normalAttackBtn").addEventListener("pointerleave", () => {
    $("normalAttackBtn").classList.remove("tooltip-suppressed");
  });
  $("potionBtn").addEventListener("click", usePotion);
  $("saveBtn").addEventListener("click", saveGame);
  // 0.11.183：重置是**不可逆**的（resetGame 直接 clearStorage + 清状态回选职业页），原来单击就执行。
  // 顶栏和设置面板两处入口都能被误触，而 0.11.182 刚把存档行提到设置面板首屏，误触代价更高。
  // 改成与拆解 / 强化同款的两段式：第一次只进确认态（CONFIRM_WINDOW_MS 内不再点自动撤销），第二次才清档。
  // 只绑顶栏这一颗：设置面板里的 [data-save-action="reset"] 由下面 #0.8.14 的点击代理统一转进来，
  // 两边都绑会让一次点击穿过两层监听——第一层进确认态、第二层立刻执行，等于没有确认。
  $("resetBtn").addEventListener("click", (event) => {
    event.preventDefault();
    handleResetIntent();
  });
  $("muteBtn").addEventListener("click", () => {
    const muted = toggleMute();
    refreshMuteLabel();
    refreshViewZoomButtons();
    showToast(muted ? "音效已关闭" : "音效已开启");
  });
  refreshMuteLabel();
  $("exportBtn").addEventListener("click", exportSave);
  $("importBtn").addEventListener("click", () => handleImportIntent());
  $("importFile").addEventListener("change", (event) => {
    const file = event.target.files?.[0];
    if (file) importSave(file);
    event.target.value = "";
  });

  // 0.11.184：把「两段式确认」抽成通用工厂——重置（0.11.183）与导入（本版）共用一套状态与样式。
  // 第一次点击只进确认态（按钮变红 + toast 说明后果），CONFIRM_WINDOW_MS 内第二次才真正执行，超时自动撤销。
  // 所有入口（顶栏按钮 / 设置面板存档行）共用一份状态，一起变样——否则「左上看不出来、右下已经在等你再点」。
  function createTwoStageConfirm({ selector, message, onConfirm }) {
    let armedUntil = 0;
    let timer = null;
    const buttons = () => [...document.querySelectorAll(selector)];
    const paint = (armed) => {
      buttons().forEach((button) => {
        button.classList.toggle("confirming", armed);
        if (armed) {
          button.dataset.confirm = "1";
          button.setAttribute("aria-label", message);
        } else {
          delete button.dataset.confirm;
          button.removeAttribute("aria-label");
        }
      });
    };
    const clear = () => {
      armedUntil = 0;
      if (timer) clearTimeout(timer);
      timer = null;
      paint(false);
    };
    const handler = () => {
      if (performance.now() < armedUntil) {
        clear();
        onConfirm();
        return;
      }
      armedUntil = performance.now() + CONFIRM_WINDOW_MS;
      paint(true);
      showToast(message);
      if (timer) clearTimeout(timer);
      timer = setTimeout(clear, CONFIRM_WINDOW_MS);
    };
    handler.clear = clear;
    return handler;
  }

  // 重置：resetGame() 直接 clearStorage + 回选职业页，不可逆，必须两段式。
  const handleResetIntent = createTwoStageConfirm({
    selector: '#resetBtn, [data-save-action="reset"]',
    message: "再点一次「重置」会清除本地存档，无法恢复",
    onConfirm: resetGame
  });
  // 导入：选定文件后会**覆盖**当前存档，和重置同级，同样两段式（真正的文件选择放在第二次点击之后）。
  const handleImportIntent = createTwoStageConfirm({
    selector: '#importBtn, [data-save-action="import"]',
    message: "再点一次「导入」会用所选文件覆盖当前存档",
    onConfirm: () => $("importFile").click()
  });

  // 0.8.14：窄屏顶栏只留高频按钮，导出/导入/保存/重置移入设置面板。
  // 这里做点击代理而不是复制逻辑，保证两条入口永远走同一段代码。
  document.querySelectorAll("[data-save-action]").forEach((button) => {
    button.addEventListener("click", () => {
      // 重置 / 导入走同一段确认逻辑，不再 source.click()——目标按钮自己也绑了监听时，
      // 一次点击会穿过两层：第一层进确认态、第二层当场执行，确认形同不存在。
      if (button.dataset.saveAction === "reset") {
        handleResetIntent();
        return;
      }
      if (button.dataset.saveAction === "import") {
        handleImportIntent();
        return;
      }
      const source = { export: "exportBtn", save: "saveBtn" }[button.dataset.saveAction];
      if (source) $(source).click();
    });
  });
  $("skillBtn").addEventListener("click", () => {
    $("skillModal").classList.toggle("hidden");
    syncReadPanelPause();
    renderAll();
  });
  // 键位设置弹窗：点击动作进入捕获态，下一次按键即绑定（Esc 取消，校验失败保持捕获）。
  // 0.11.178：难度按钮改成开面板（三档状态 + 缺口文案一次看全），不再盲点轮转。
  $("difficultyBtn").addEventListener("click", () => {
    $("difficultyModal").classList.toggle("hidden");
    syncReadPanelPause();
    renderAll();
  });
  $("difficultyModal").addEventListener("click", (event) => {
    if (event.target.closest("[data-close-difficulty]")) {
      $("difficultyModal").classList.add("hidden");
      syncReadPanelPause();
      renderAll();
      return;
    }
    const pick = event.target.closest("[data-pick-difficulty]");
    if (pick && !pick.disabled) {
      setDifficulty(pick.dataset.pickDifficulty);
      renderAll();
    }
  });
  // 0.6.0 P2：怪物图鉴面板。
  $("bestiaryBtn").addEventListener("click", () => {
    // 0.11.187：图鉴要的是全部 100 张图的分组；地图还没懒加载完时主动催一次，
    // 不要让玩家盯着「载入中…」等启动定时器（默认 2.5 秒后才开始）。
    if (!mapsLoaded()) loadMaps().catch(() => {});
    $("bestiaryModal").classList.toggle("hidden");
    syncReadPanelPause();
    renderAll();
  });
  $("bestiaryModal").addEventListener("click", (event) => {
    if (event.target.closest("[data-close-bestiary]")) {
      $("bestiaryModal").classList.add("hidden");
      syncReadPanelPause();
      renderAll();
    }
  });
  $("settingsBtn").addEventListener("click", () => {
    keybindCapture.action = null;
    // 0.11.174：设置浮层盖住整个画面，不许与商店叠在一起。叠着的话 reason 会停在 "shop"，
    // 于是「设置开着」时提示写商店、喝药放行也照旧生效——玩家会以为是设置页在纵容。
    // 打开设置就先把店收掉（closeShop 自己会解冻），随后由设置自己接管 reason。
    if (state?.shopOpen) closeShop();
    $("skillModal").classList.add("hidden");
    // 0.11.45：先收掉技能面板造成的暂停，再让设置面板自己接管暂停 reason，
    // 否则“技能面板暂停中→点设置”会保留 reason=panel，关设置后 sync 把玩家直接解暂停。
    syncReadPanelPause();
    $("settingsModal").classList.toggle("hidden");
    // 0.8.45：打开设置即暂停，避免玩家看键位/存档时被怪打死；关闭设置再恢复。
    if (state) {
      if (!$("settingsModal").classList.contains("hidden")) setPaused(true, "settings");
      else if (pauseState.reason === "settings") setPaused(false);
    }
    refreshViewZoomButtons();
    renderKeybindPanel();
  });
  $("settingsModal").addEventListener("click", (event) => {
    const keyButton = event.target.closest("[data-keybind-action]");
    if (keyButton) {
      keybindCapture.action = keyButton.dataset.keybindAction;
      renderKeybindPanel();
      showToast("请按下新的按键（Esc 取消）");
      return;
    }
    const zoomButton = event.target.closest("[data-view-zoom]");
    if (zoomButton) {
      setViewZoom(Number(zoomButton.dataset.viewZoom));
      refreshViewZoomButtons();
      renderAll();
      showToast(`画面缩放 ${Math.round(getViewZoom() * 100)}%`);
      return;
    }
    if (event.target.closest("[data-close-settings]")) {
      keybindCapture.action = null;
      $("settingsModal").classList.add("hidden");
      if (pauseState.reason === "settings") setPaused(false);
      renderKeybindPanel();
    }
  });
  // 0.8.45 暂停按钮/遮罩/后台自动暂停。
  $("pauseBtn").addEventListener("click", () => {
    togglePause();
    renderAll();
  });
  $("pauseOverlay").addEventListener("click", () => setPaused(false));
  $("pauseOverlay").addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") setPaused(false);
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && state && !pauseState.paused) setPaused(true, "background");
  });
  $("keybindReset").addEventListener("click", () => {
    resetKeybinds();
    keybindCapture.action = null;
    renderKeybindPanel();
    renderAll();
    showToast("键位已恢复默认（普攻 X）");
  });
  // 技能升级弹窗内的升级按钮（事件委托，弹窗内容重建不需要重绑）
  $("skillModal").addEventListener("click", (event) => {
    if (event.target.closest("[data-close-modal]")) {
      $("skillModal").classList.add("hidden");
      syncReadPanelPause();
      renderAll();
      return;
    }
    const button = event.target.closest("[data-upgrade-skill]");
    if (button) upgradeSkill(Number(button.dataset.upgradeSkill));
    const runeButton = event.target.closest("[data-summon-rune]");
    if (runeButton) setSummonRune(runeButton.dataset.summonRune);
  });
  // 低等级进图确认弹层（替代 window.confirm）
  $("travelConfirm").addEventListener("click", (event) => {
    if (event.target.closest("[data-travel-ok]")) confirmTravel();
    if (event.target.closest("[data-travel-cancel]")) cancelTravel();
  });
  // 0.11.164：补一句长按入口，否则触屏上拆解按钮被隐藏后玩家找不到拆解路径。
  $("inventoryHint").addEventListener("click", () =>
    showToast("背包装备会影响战力，锁定只防误操作，不提供死亡保护（长按背包格查看详情 / 拆解）")
  );
  setupJoystick();
  // 背包格长按计时（0.11.164）：长按 480ms 弹出底部物品详情条。
  // 之所以不继续放大格内控件：手机上格子只有 27px（320 档），塞不进 44px 的触摸目标。
  const LONG_PRESS_MS = 480;
  let longPressTimer = 0;
  let longPressStart = null;
  let suppressInventoryClickUntil = 0;
  // 背包点击使用事件委托，只在启动时绑定一次，避免渲染层每帧重建监听器
  $("inventoryGrid").addEventListener("click", (event) => {
    // 长按已经弹出详情条时，随之而来的 click 不再触发穿戴（否则会「先弹条又立刻穿」）。
    if (performance.now() < suppressInventoryClickUntil) return;
    // 拆解按钮优先：点击「拆」拆解该装备（返还基础材料与金币），不触发穿戴。
    const salvageBtn = event.target.closest("[data-salvage-id]");
    if (salvageBtn) {
      // 0.11.156：拆解是不可逆的（装备直接消失，只返 1 件材料 + 10% 金币），
      // 手机上「拆」只有十几像素、紧贴装备格，单击即拆的误触代价太大。
      // 改成与强化同款的两段式：第一次只进确认态（CONFIRM_WINDOW_MS 后自动撤销），再点一次才拆。
      if (salvageBtn.dataset.confirm !== "1") {
        salvageBtn.dataset.confirm = "1";
        salvageBtn.classList.add("confirming");
        showToast("再次点击「拆」确认：返还 1 黑铁矿石与 10% 价值金币，装备会消失");
        setTimeout(() => {
          if (!salvageBtn.isConnected) return;
          delete salvageBtn.dataset.confirm;
          salvageBtn.classList.remove("confirming");
        }, CONFIRM_WINDOW_MS);
        return;
      }
      salvageItem(salvageBtn.dataset.salvageId);
      return;
    }
    const button = event.target.closest("[data-item-index]");
    if (!button) return;
    // 0.11.172：详情条还开着时又点了其它格子（短按=穿戴）——先把条收掉。
    // 否则条里显示的是已经穿到身上的那件，sheetItem() 再也找不到它，后续「拆解」只会把条关掉。
    if (itemSheet?.style.display === "flex") closeItemSheet();
    equipItem((state.inventory || [])[Number(button.dataset.itemIndex)]);
  });
  // 0.11.164：物品详情条。触屏上格内「拆」已隐藏（game.css 的 pointer:coarse），
  // 长按格子 → 这条底部详情条，穿戴 / 拆解都是 ≥44px 的按钮，不再靠 27px 小格抢命中。
  // 样式写在 index.html 内联，不依赖延迟 CSS；显示状态用 inline display 控制，首帧就可靠。
  const itemSheet = $("itemSheet");
  let sheetItemId = "";
  let sheetConfirmTimer = 0;
  const sheetItem = () => (state.inventory || []).find((entry) => entry.id === sheetItemId) || null;
  // 0.11.172：详情条盖住画布 24%–64%（390×844 123/405、320×568 123/190 实测），但世界照跑——
  // 玩家长按看属性、确认拆解的那几秒会被怪贴脸打，还看不见战场。开条即暂停（reason="sheet"），
  // 关条解冻；条上的「穿戴 / 拆解 / 关闭」都是 DOM 直接事件，不经过暂停门，暂停不影响它们。
  function syncSheetPause() {
    if (!state) return;
    if (itemSheet?.style.display === "flex") {
      setPaused(true, "sheet");
      return;
    }
    if (pauseState.reason === "sheet") setPaused(false);
  }
  const resetSheetSalvage = () => {
    const btn = $("itemSheetSalvage");
    if (!btn) return;
    delete btn.dataset.confirm;
    btn.textContent = "拆解";
  };
  function closeItemSheet() {
    sheetItemId = "";
    if (sheetConfirmTimer) {
      clearTimeout(sheetConfirmTimer);
      sheetConfirmTimer = 0;
    }
    resetSheetSalvage();
    if (itemSheet) {
      itemSheet.style.display = "none";
      itemSheet.style.bottom = "0px";
    }
    document.body.classList.remove("sheet-open");
    document.body.style.removeProperty("--sheet-h");
    syncSheetPause();
  }
  function openItemSheet(item) {
    if (!item || !itemSheet) return;
    sheetItemId = item.id;
    resetSheetSalvage();
    const isMaterial = item.slot === "material";
    $("itemSheetName").textContent = `${item.name}${item.enhance ? ` +${item.enhance}` : ""}`;
    $("itemSheetMeta").textContent = isMaterial ? `材料 ×${item.count || 1}` : `有效战力 ${effectiveItemPower(item)}`;
    const affixText = (item.affixes || []).map((affix) => `${affix.label} +${affix.value}${affix.percent ? "%" : ""}`).join("、");
    $("itemSheetDesc").textContent = [item.desc || "", affixText ? `词缀：${affixText}` : ""].filter(Boolean).join("　·　");
    // 材料既不能穿戴也不能拆解，按钮直接收起，只留「关闭」；消耗品按钮文案是「使用」。
    const equipBtn = $("itemSheetEquip");
    equipBtn.style.display = isMaterial ? "none" : "";
    equipBtn.textContent = item.slot === "consumable" ? "使用" : "穿戴";
    $("itemSheetSalvage").style.display = EQUIPMENT_SLOT_KEYS.includes(item.slot) ? "" : "none";
    itemSheet.style.display = "flex";
    // 0.11.166：失败重试条（z-index 60）比详情条（26）高，两者又都在底部。详情条的 bottom 用
    // --sheet-bottom 计算，由 load-retry-banner 在条显隐时维护，条在场就不会盖住「拆解 / 关闭」。
    // toast 固定在底部 100px、z-index 20（在详情条之下）：条一开就把它抬到详情条上方，
    // 用 --sheet-h 传递详情条高度，CSS 里算偏移。
    document.body.classList.add("sheet-open");
    document.body.style.setProperty("--sheet-h", `${Math.round(itemSheet.getBoundingClientRect().height)}px`);
    syncSheetPause();
  }
  $("itemSheetEquip").addEventListener("click", () => {
    const item = sheetItem();
    closeItemSheet();
    if (item) equipItem(item);
  });
  $("itemSheetSalvage").addEventListener("click", (event) => {
    const item = sheetItem();
    const btn = event.currentTarget;
    if (!item) {
      closeItemSheet();
      return;
    }
    // 拆解不可逆：条内同样两段式，第一次只进确认态，CONFIRM_WINDOW_MS 后自动撤销。
    if (btn.dataset.confirm !== "1") {
      btn.dataset.confirm = "1";
      btn.textContent = "确认拆解？";
      showToast("再点一次「确认拆解」：返还 1 黑铁矿石与 10% 价值金币，装备会消失");
      if (sheetConfirmTimer) clearTimeout(sheetConfirmTimer);
      sheetConfirmTimer = setTimeout(() => {
        sheetConfirmTimer = 0;
        resetSheetSalvage();
      }, CONFIRM_WINDOW_MS);
      return;
    }
    closeItemSheet();
    salvageItem(item.id);
  });
  $("itemSheetClose").addEventListener("click", closeItemSheet);
  // 长按识别：按下 480ms 未抬起且未移动 → 弹条；移动超过 10px 视为滑动，取消。
  const clearLongPress = () => {
    if (longPressTimer) {
      clearTimeout(longPressTimer);
      longPressTimer = 0;
    }
    longPressStart = null;
  };
  $("inventoryGrid").addEventListener("pointerdown", (event) => {
    const slot = event.target.closest(".inventory-slot");
    // 空格子只是占位；格内「拆」按钮自己的点击走原逻辑。
    if (!slot || slot.classList.contains("empty") || event.target.closest("[data-salvage-id]")) return;
    const index = Number(slot.dataset.itemIndex);
    longPressStart = { x: event.clientX, y: event.clientY, index };
    longPressTimer = setTimeout(() => {
      longPressTimer = 0;
      const start = longPressStart;
      longPressStart = null;
      if (!start) return;
      const item = (state.inventory || [])[start.index];
      if (!item) return;
      // 让紧随其后的 click 失效，避免「弹条的同一秒又把装备穿上」。
      suppressInventoryClickUntil = performance.now() + 700;
      navigator.vibrate?.(12);
      openItemSheet(item);
    }, LONG_PRESS_MS);
  });
  $("inventoryGrid").addEventListener("pointermove", (event) => {
    if (!longPressStart) return;
    if (Math.hypot(event.clientX - longPressStart.x, event.clientY - longPressStart.y) > 10) clearLongPress();
  });
  for (const type of ["pointerup", "pointercancel", "pointerleave"]) $("inventoryGrid").addEventListener(type, clearLongPress);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && itemSheet?.style.display === "flex") closeItemSheet();
  });
  // 0.8.43：装备槽不再“点一下就扣钱强化”。首次点击只显示报价，3 秒内再点一次才执行，
  // 避免玩家想查看装备时误触强化（旧版单击直接扣金币且可能失败）。
  $("equipmentGrid").addEventListener("click", (event) => {
    const button = event.target.closest("[data-equip-slot]");
    if (!button) return;
    const slot = button.dataset.equipSlot;
    const item = state?.player?.equipment?.[slot];
    if (!item) {
      showToast(`${EQUIPMENT_SLOTS[slot]?.label || slot}部位还没有穿戴装备`);
      return;
    }
    if (button.dataset.confirm !== "1") {
      const quote = enhanceQuote(item, state.player.gold, state.inventory || []);
      if (!quote.canEnhance) {
        showToast(quote.reason);
        return;
      }
      button.dataset.confirm = "1";
      button.classList.add("confirming");
      showToast(
        `再次点击「${EQUIPMENT_SLOTS[slot]?.label || slot}」强化 +${(item.enhance || 0) + 1}：消耗 ${quote.cost} 金币，成功率 ${Math.round(quote.rate * 100)}%`
      );
      setTimeout(() => {
        if (!button.isConnected) return;
        delete button.dataset.confirm;
        button.classList.remove("confirming");
      }, CONFIRM_WINDOW_MS);
      return;
    }
    delete button.dataset.confirm;
    button.classList.remove("confirming");
    enhanceItem(slot);
  });
  // 城镇杂货商（0.3.5）：购买与词缀重铸都走事件委托，面板重建不需要重绑。
  $("shopClose").addEventListener("click", closeShop);
  // 0.11.174：商店浮层里的「喝药」按钮，与按 1 走同一个 usePotion（按钮文案与禁用态由 renderShopPanel 维护）。
  $("shopPotionBtn").addEventListener("click", () => {
    usePotion();
    renderAll();
  });
  // 0.11.62：目标卡完成态的「前往出口」，触屏端换图的唯一入口。
  $("travelBtn").addEventListener("click", runTravelAction);
  // 0.11.61：画布左下的「F 交互」按钮——手机没有键盘，这是拾取 / 宝箱 / 传送门 / 商店的唯一触摸入口。
  $("interactBtn").addEventListener("click", collectDrops);
  $("shopCard").addEventListener("click", (event) => {
    const buyButton = event.target.closest("[data-buy]");
    if (buyButton) {
      buyGoods(buyButton.dataset.buy);
      return;
    }
    // 0.8.25：印记兑换（data-buy-marks="slot"）。
    const marksButton = event.target.closest("[data-buy-marks]");
    if (marksButton) {
      buyMarksGood(marksButton.dataset.buyMarks);
      return;
    }
    const reforgeButton = event.target.closest("[data-reforge]");
    if (reforgeButton) reforgeEquipped(reforgeButton.dataset.reforge);
    // 0.4.2：词缀锁定芯片（data-reforge-lock="slot:affixIndex"）
    const lockChip = event.target.closest("[data-reforge-lock]");
    if (lockChip) {
      const [slotKey, affixIndex] = lockChip.dataset.reforgeLock.split(":");
      toggleReforgeLock(slotKey, Number(affixIndex));
    }
  });
}
