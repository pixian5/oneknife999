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
  pauseState,
  previewEquipStats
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
import { $, distance, fmtCount } from "./util.js";
import { isMuted, toggleMute, unlockAudio } from "./audio.js";
import { loadKeybinds, actionForKey, setKeybind, resetKeybinds, keyLabel } from "./keybinds.js";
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
  salvageWeakItems,
  enhanceItem,
  buyGoods,
  reforgeEquipped,
  toggleReforgeLock,
  closeShop,
  upgradeSkill,
  setSummonRune,
  setDifficulty,
  enterAbyss,
  leaveAbyss,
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
  // 0.11.567：画布直连按钮（前往出口 / 交互）不是键盘动作，走不到 keydown 的暂停守卫；
  // 暂停中必须先按顶层暂停原因拒绝并给出退路，否则详情条打开时点「前往出口」会直接换图、
  // 把旧详情条和 sheet 暂停一起带到新地图；商店打开时也会绕过暂停直接离店换图。
  if (denyPausedAction()) return;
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
  // 0.11.412：深层清层后的「三选一」只能选卡（面板无关闭键，Esc 也被它捕获），
  // 这里必须说清退路，否则玩家按 T 只会被「点画布 / 按 Esc」这两条无效建议绕住。
  blessing: "先选一张深层祝福：点卡片或按 1–3（不选无法继续深入）",
  manual: "游戏已暂停：点一下画布上的「已暂停」或按 Esc 继续",
  background: "切到后台时已暂停：按 Esc 或点「已暂停」继续",
  settings: "键位设置开着：按 Esc 或点「关闭」回到战斗",
  panel: "面板开着：按 Esc 或点面板上的「关闭」收起继续",
  shop: () => `商店开着：按 Esc 或按 ${keyLabel("pickup")}（点「关闭」）离店继续`,
  sheet: "物品详情开着：按 Esc 或点「关闭」收起继续",
  // 0.11.565：换图确认层没有暂停遮罩，退路是弹层按钮或 Esc 取消。
  travel: "换图确认开着：点按钮或按 Esc"
};
function pauseHintFor(reason) {
  const hint = PAUSE_HINTS[reason];
  if (typeof hint === "function") return hint();
  return hint || "现在不能操作：先关掉打开的窗口（Esc）";
}
// 0.11.567：画布按钮与键盘动作共用同一套暂停拒绝口径；商店浮层下仅「交互」保留关店语义。
function denyPausedAction(allowShop = false) {
  if (!pauseState.paused) return false;
  const cover = coveredPauseReason() || pauseState.reason;
  if (allowShop && cover === "shop") return false;
  showToast(pauseHintFor(cover), true);
  return true;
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
    // 已经是手动/后台/设置暂停时不改 reason，免得关闭弹层把玩家的暂停一起解掉。
    // 0.11.553：压在商店 / 物品详情条上时要切到 panel——顶层是只读面板，
    // 若还记着底下的 shop，按 F 会把面板底下的商店关掉、按 Q 会穿透面板直接喝药。
    // 关闭面板时 setPaused(false) 会按 coveredPauseReason() 落回 shop / sheet，仍保持暂停。
    // 0.11.556：从设置切到只读面板（设置已先收起）时同样要把 reason 从 settings 接管到 panel，
    // 否则关闭面板后没人认领这次暂停，玩家会卡在世界不动。
    if (!pauseState.paused) setPaused(true, "panel");
    else if (pauseState.reason === "shop" || pauseState.reason === "sheet" || pauseState.reason === "settings") setPaused(true, "panel");
    return;
  }
  if (pauseState.reason === "panel") setPaused(false);
}
// 从 main.js 拆出：与 main 的循环引用只发生在事件回调里（函数声明提升后绑定安全）。

function closeReadPanels(exceptId = "") {
  for (const id of READ_PANEL_IDS) {
    if (id !== exceptId) $(id).classList.add("hidden");
  }
}

// 0.11.566：物品详情条（z-index 26）打开时顶栏仍可点、快捷键也放行面板类动作；
// 若设置 / 技能 / 图鉴 / 难度（z-index 10）直接在背后打开，焦点会被抢到被条盖住的按钮上，
// 两层模态叠在一起（按 Esc 还会把条和面板一起关掉）。面板切换前先走完整关闭流程收起详情条，
// 再由目标面板接管暂停与焦点（与 0.11.556 设置 ↔ 只读面板互斥同口径）。
function closeSheetForPanel() {
  if (document.body.classList.contains("sheet-open")) $("itemSheetClose")?.click();
}

function hideSettingsForPanel() {
  const settings = $("settingsModal");
  if (!settings || settings.classList.contains("hidden")) return;
  keybindCapture.action = null;
  settings.classList.add("hidden");
  renderKeybindPanel();
}

// 0.11.556：技能 / 图鉴 / 难度三个只读面板与设置互斥，同一时刻台前只保留最上面那一个。
// 旧实现各自 toggle：图鉴开着按 K，技能面板开在背后被图鉴盖住（画面毫无反应），关掉图鉴后
// 技能面板突然露出来；设置开着按 B 也会在背后叠图鉴，按 O 关设置后反而停在「图鉴 + 暂停」。
// 现在按另一个面板的快捷键 / 按钮即直接切过去；设置开着时按 K / B 也先收起设置再切面板。
function toggleReadPanel(id) {
  const modal = $(id);
  if (!modal) return;
  closeSheetForPanel();
  const willOpen = modal.classList.contains("hidden");
  if (willOpen) {
    hideSettingsForPanel();
    closeReadPanels(id);
  }
  modal.classList.toggle("hidden");
  syncReadPanelPause();
  renderAll();
}

// 0.11.532：图鉴 / 设置原先只有顶栏按钮入口，现在补上可改键快捷键（默认 B / O）。
// 按钮点击与快捷键共用这两个开关函数，保证两条入口的暂停、关店、懒面板刷新逻辑完全一致。
function toggleBestiaryPanel() {
  // 0.11.187：图鉴要的是全部 100 张图的分组；地图还没懒加载完时主动催一次，
  // 不要让玩家盯着「载入中…」等启动定时器（默认 2.5 秒后才开始）。
  if (!mapsLoaded()) loadMaps().catch(() => {});
  toggleReadPanel("bestiaryModal");
}

function toggleSettingsPanel() {
  keybindCapture.action = null;
  closeSheetForPanel();
  // 0.11.174：设置浮层盖住整个画面，不许与商店叠在一起。叠着的话 reason 会停在 "shop"，
  // 于是「设置开着」时提示写商店、喝药放行也照旧生效——玩家会以为是设置页在纵容。
  // 打开设置就先把店收掉（closeShop 自己会解冻），随后由设置自己接管 reason。
  if (state?.shopOpen) closeShop();
  // 0.11.556：技能 / 图鉴 / 难度三个只读面板全部先收起（原来只收技能，图鉴 / 难度会留在设置背后）。
  closeReadPanels();
  // 0.11.45：先收掉只读面板造成的暂停，再让设置面板自己接管暂停 reason，
  // 否则“面板暂停中→点设置”会保留 reason=panel，关设置后 sync 把玩家直接解暂停。
  syncReadPanelPause();
  $("settingsModal").classList.toggle("hidden");
  // 0.8.45：打开设置即暂停，避免玩家看键位/存档时被怪打死；关闭设置再恢复。
  // 0.11.568：若打开前已是手动 / 后台暂停，设置不接管 reason（谁暂停谁恢复），否则关设置会误解冻；
  // 商店 / 只读面板 / 详情条已在上面关掉并把暂停交还，只有本来就未暂停时才由设置接管暂停。
  if (state) {
    if (!$("settingsModal").classList.contains("hidden")) {
      if (!pauseState.paused) setPaused(true, "settings");
    } else if (pauseState.reason === "settings") setPaused(false);
  }
  refreshViewZoomButtons();
  renderKeybindPanel();
}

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
  // 0.11.398：原来直接写 textContent，会把按钮里的 <img class="btn-ico">（音效图标）一起抹掉，
  // 顶栏于是变成「四个带图标按钮 + 一个纯文字按钮」——412/430 档实测 57/57/57/57/36，
  // 375/390 档 53/53/53/53/44，静音键明显窄一截且没有图标。改成只改文本节点，图标原位保留；
  // 同时把开关状态暴露给读屏（aria-pressed）。
  const muteBtn = $("muteBtn");
  if (!muteBtn) return;
  const label = isMuted() ? "静音中" : "音效";
  // 必须挑「非空文本节点」：按钮内部是 `\n  <img …/>音效\n`，首个文本节点是缩进空白，
  // 改它会变成「音效(前) + 音效(后)」两段重复。
  const textNodes = [...muteBtn.childNodes].filter((node) => node.nodeType === 3);
  const labelNode = textNodes.find((node) => node.textContent.trim());
  if (labelNode) labelNode.textContent = label;
  else {
    textNodes.forEach((node) => node.remove());
    muteBtn.appendChild(document.createTextNode(label));
  }
  muteBtn.setAttribute("aria-pressed", String(isMuted()));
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
    // 面板类动作（K 技能面板、B 图鉴、O 设置、M 静音、改键）不依赖 state，仍允许使用。
    const panelOnly =
      action === "skillUpgrade" || action === "bestiary" || action === "settings" || action === "mute" || action === "keybind";
    if (!state && !panelOnly) {
      showToast("请先选择职业开始游戏");
      return;
    }
    // 0.11.171：商店打开的暂停（reason=shop）必须放行「交互」——F 是玩家默认的关店键，
    // 拦住它就等于把人锁在店里。其余动作照旧拒绝。
    const shopEscape = pauseState.paused && pauseState.reason === "shop" && action === "pickup";
    // 0.11.533：暂停快捷键（默认 P）在暂停中也要放行，用来恢复；其余动作仍按暂停守卫拒绝。
    const pauseKey = action === "pause";
    // 0.11.174：商店开着时额外放行「喝药」——浮层里买了药就能就地喝一瓶，
    // 不用关店再开店；其余暂停层（手动 / 设置 / 面板 / 详情条 / 后台）仍拒绝喝药。
    const shopPotionEscape = pauseState.paused && pauseState.reason === "shop" && action === "potion";
    // 0.8.45 暂停期间只允许开面板/静音/改键/暂停继续；攻击、技能、药水、拾取、传送全部拒绝。
    if (pauseState.paused && !panelOnly && !shopEscape && !shopPotionEscape && !pauseKey) {
      // 0.11.175：reason 可能停在下面那一层（例如商店开着再按 K 打开技能面板），
      // 提示要按「现在真正盖住画面的那一层」说，否则会教玩家去按一个用不上的键。
      // 0.11.536：守卫提示是玩家刚按键后的即时反馈，插队显示，不能排在旧 Toast（如「已复活 / 继续游戏」）后面。
      showToast(pauseHintFor(coveredPauseReason() || pauseState.reason), true);
      return;
    }
    // 0.11.532：深层三选一没有退路（面板无关闭键、Esc 被捕获），此时按 B / O / 暂停键不能把图鉴、设置或暂停盖上；
    // 尤其设置入口会接管暂停 reason，关闭时可能把祝福面板留在画面上却解冻世界。与 T 等动作同一句提示。
    // 0.11.554：K（技能面板）同属只读面板，原先漏挡：技能面板会开在三选一后面，选完卡才突然露出来并停在 panel 暂停。
    // 0.11.565：换图确认层（travel）同理——它 z-index 15 盖住画面，面板类按键不能绕过暂停守卫在背后开面板，
    // 否则设置/技能面板会叠在确认层后面并被焦点陷阱当成最上层（实测按 O 开设置、焦点被抢走）。
    const modalCover = coveredPauseReason();
    if (
      (action === "bestiary" || action === "settings" || action === "pause" || action === "skillUpgrade") &&
      (modalCover === "blessing" || modalCover === "travel")
    ) {
      // 0.11.536：同上，退路提示也要立即显示，否则玩家连按几个键都看不到原因。
      showToast(pauseHintFor(modalCover), true);
      return;
    }
    if (action === "attack") normalAttack();
    if (action === "potion") usePotion();
    if (action === "pickup") collectDrops();
    if (action === "ultimate") oneMoment();
    if (action === "skillUpgrade") toggleReadPanel("skillModal");
    if (action === "bestiary") toggleBestiaryPanel();
    if (action === "settings") toggleSettingsPanel();
    // 0.11.533：暂停 / 继续与画布暂停键同口径：商店 / 物品详情开着时等同关闭，
    // 设置或只读面板开着时只提示该层退路（不越层解冻），干净战斗态才真正切换暂停。
    if (action === "pause") {
      const covered = coveredPauseReason();
      if (covered && covered !== "shop" && covered !== "sheet") {
        // 0.11.536：设置 / 面板开着按暂停键的退路提示同样插队，立即反馈。
        showToast(pauseHintFor(covered), true);
        return;
      }
      togglePause();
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
  // 0.11.317：离开深层是不可逆的（本趟祝福清空），沿用两段式确认；
  // 按钮每次重渲染都会换新元素，所以用 selector 代理 + 按元素武装。
  const handleLeaveAbyssIntent = createTwoStageConfirm({
    selector: "[data-abyss-leave]",
    message: "再点一次「离开深层」：本趟祝福清空，最深纪录保留",
    onConfirm: () => leaveAbyss()
  });
  $("regionList").addEventListener("click", (event) => {
    // 0.11.569：区域导航的「继续深层 / 离开深层」是直接换图的按钮，桌面常驻侧栏在详情条 / 手动暂停时
    // 仍在画布外可点；不拦会绕过暂停守卫（详情条开着点「继续深层」会把旧条与 sheet 暂停带进深层）。
    // 与 0.11.567 画布按钮同口径：先按顶层暂停原因拒绝并给出退路，未暂停时保持原行为。
    const button = event.target.closest("[data-abyss-leave]");
    if (button) {
      if (denyPausedAction()) return;
      handleLeaveAbyssIntent(button);
      return;
    }
    // 0.11.319：主线导航里的「继续深层」——进深层不丢任何东西（祝福本来就已清空），不需要二次确认。
    if (event.target.closest("[data-abyss-enter]")) {
      if (denyPausedAction()) return;
      enterAbyss();
    }
  });
  $("importBtn").addEventListener("click", () => handleImportIntent());
  $("importFile").addEventListener("change", (event) => {
    const file = event.target.files?.[0];
    if (file) importSave(file);
    event.target.value = "";
  });

  // 0.11.184：把「两段式确认」抽成通用工厂——重置（0.11.183）与导入（本版）共用一套状态与样式。
  // 第一次点击只进确认态（按钮变红 + toast 说明后果），CONFIRM_WINDOW_MS 内第二次才真正执行，超时自动撤销。
  // 所有入口（顶栏按钮 / 设置面板存档行）共用一份状态，一起变样——否则「左上看不出来、右下已经在等你再点」。
  // 0.11.191：加 `armedLabel` / `idleLabel`——详情条的「拆解」靠改文案表达确认态（原来手写了一份），
  // 收编后四处不可逆操作（重置 / 导入 / 拆解 / 强化文案）共用一套状态机与撤销计时。
  // 0.11.193：再扩两处能力，收编最后两个手写确认态（背包格「拆」、装备格「强化」）：
  //   - `resolveMessage(el)`：文案按元素现算，返回假值表示「这一次不进确认态」（调用方已 toast 原因）；
  //   - `handler(el)`：按元素孤立状态——只有同一个按钮的第二次点击才算确认，
  //     否则相邻格子的误触会替玩家把上一个确认按下去。
  function createTwoStageConfirm({ selector, message, onConfirm, armedLabel = "", idleLabel = "", resolveMessage = null }) {
    let armedUntil = 0;
    let timer = null;
    let armedEl = null;
    let armedMessage = "";
    const buttons = () => [...document.querySelectorAll(selector)];
    const paint = (armed, target = null) => {
      const list = target ? [target] : buttons();
      list.forEach((button) => {
        button.classList.toggle("confirming", armed);
        if (armedLabel) button.textContent = armed ? armedLabel : idleLabel;
        if (armed) {
          button.dataset.confirm = "1";
          button.setAttribute("aria-label", armedMessage || "");
        } else {
          delete button.dataset.confirm;
          button.removeAttribute("aria-label");
        }
      });
    };
    const clear = () => {
      armedUntil = 0;
      armedEl = null;
      armedMessage = "";
      if (timer) clearTimeout(timer);
      timer = null;
      paint(false);
    };
    // target 传了就只作用于该元素（动态重建的背包格 / 装备格）；
    // 不传保持原语义：所有同 selector 的按钮一起变样（顶栏与设置面板两处重置）。
    const handler = (target = null) => {
      const element = target || buttons()[0];
      if (!element) return;
      const armed = target ? armedEl === element : performance.now() < armedUntil;
      if (armed && performance.now() < armedUntil) {
        clear();
        onConfirm(element);
        return;
      }
      if (armedEl && armedEl !== element) clear();
      const text = resolveMessage ? resolveMessage(element) : message;
      if (!text) return;
      armedUntil = performance.now() + CONFIRM_WINDOW_MS;
      armedEl = target ? element : null;
      armedMessage = text;
      paint(true, target);
      showToast(text);
      if (timer) clearTimeout(timer);
      timer = setTimeout(clear, CONFIRM_WINDOW_MS);
    };
    handler.clear = clear;
    return handler;
  }

  // 重置：resetGame() 直接 clearStorage + 回选职业页，不可逆，必须两段式。
  // 0.11.482：收浮层 / 清暂停 / 清键位捕获态都挪进 main.js 的 endRun()——拆局只有一处实现，
  // 这里只负责「两次点击」这一层，不再复制清理步骤。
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
  $("skillBtn").addEventListener("click", () => toggleReadPanel("skillModal"));
  // 键位设置弹窗：点击动作进入捕获态，下一次按键即绑定（Esc 取消，校验失败保持捕获）。
  // 0.11.178：难度按钮改成开面板（三档状态 + 缺口文案一次看全），不再盲点轮转。
  $("difficultyBtn").addEventListener("click", () => toggleReadPanel("difficultyModal"));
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
  $("bestiaryBtn").addEventListener("click", toggleBestiaryPanel);
  $("bestiaryModal").addEventListener("click", (event) => {
    if (event.target.closest("[data-close-bestiary]")) {
      $("bestiaryModal").classList.add("hidden");
      syncReadPanelPause();
      renderAll();
    }
  });
  $("settingsBtn").addEventListener("click", toggleSettingsPanel);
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
  // 0.11.477：遮罩/「继续游戏」拿到焦点后，Enter/空格只许继续游戏，不能再冒泡到全局按键——
  // 否则「继续」这一下会顺手触发一个游戏动作（实测站在城里按 Enter = 继续 + 立刻开商店，
  // 商店又把自己暂停回去，玩家看到的是「按 Enter 继续，结果没继续」）。
  $("pauseOverlay").addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    event.stopPropagation();
    setPaused(false);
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
    // 拆解按钮优先：点击「拆」拆解该装备（返还基础材料与金币），不触发穿戴。
    // 0.11.305：「拆弱」按钮在背包最后一行，走同一个两段式实例，只是确认文案不同。
    const weakBtn = event.target.closest("[data-salvage-weak]");
    if (weakBtn) {
      handleGridSalvage(weakBtn);
      return;
    }
    const salvageBtn = event.target.closest("[data-salvage-id]");
    if (salvageBtn) {
      // 0.11.156：拆解是不可逆的（装备直接消失，只返 1 件材料 + 10% 金币），
      // 手机上「拆」只有十几像素、紧贴装备格，单击即拆的误触代价太大。
      // 0.11.193：改为公共工厂的按元素实例（原来手写 dataset.confirm + 裸 timer），
      // 与重置 / 导入 / 详情条拆解共用同一套确认窗口与撤销逻辑。
      handleGridSalvage(salvageBtn);
      return;
    }
    // 0.11.308：长按后的 700ms 抑制只为「别弹条又立刻穿上」，不能连工具行按钮一起吞
    // （长按看完属性紧接着点「拆弱」，第一下会白点，玩家会以为按钮坏了）。所以判在穿戴之前。
    if (performance.now() < suppressInventoryClickUntil) return;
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
  // 0.11.570：记住详情条的附加说明（套装 / 强化继承 / 深层档位），强化后重绘时原样保留。
  let sheetSlotNote = "";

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
  // 0.11.191：详情条「拆解」改走公共两段式工厂（原来手写了一份 dataset.confirm + 裸 timer）。
  // `clear` 由关条 / 关格路径调用，保证「条关掉再开」不会停在确认态。
  const handleSalvageIntent = createTwoStageConfirm({
    selector: "#itemSheetSalvage",
    message: "再点一次「确认拆解」：返还 1 黑铁矿石与 10% 价值金币，装备会消失",
    armedLabel: "确认拆解？",
    idleLabel: "拆解",
    onConfirm: () => {
      const item = sheetItem();
      closeItemSheet();
      if (item) salvageItem(item.id);
    }
  });
  const resetSheetSalvage = () => handleSalvageIntent.clear();
  function closeItemSheet() {
    sheetItemId = "";
    sheetSlotNote = "";
    resetSheetSalvage();
    if (itemSheet) {
      itemSheet.style.display = "none";
      itemSheet.style.bottom = "0px";
    }
    document.body.classList.remove("sheet-open");
    document.body.style.removeProperty("--sheet-h");
    syncSheetPause();
  }
  // 空位时给「本件全战力」，与背包格内的差值标（0.11.304）同口径。材料不参与比较。
  function sheetCompareText(item, power) {
    if (!EQUIPMENT_SLOT_KEYS.includes(item.slot)) return "消耗品";
    const equipped = (state.player.equipment || {})[item.slot];
    if (!equipped) return `该部位空着，穿上就是 +${power}`;
    const delta = power - effectiveItemPower(equipped);
    return delta > 0 ? `比当前穿戴 +${delta}` : delta < 0 ? `比当前穿戴 −${-delta}` : "与当前穿戴同级";
  }
  // 装备后三围与 render-hud 的 title 同源（previewEquipStats），触屏也能看到 before→after。
  function sheetPreviewText(item) {
    const preview = previewEquipStats(item);
    if (!preview) return "";
    const step = (before, after) => (before === after ? `${after}` : `${before}→${after}`);
    return `装备后：攻击 ${step(preview.before.attack, preview.after.attack)} · 生命 ${step(preview.before.hp, preview.after.hp)} · 防御 ${step(preview.before.defense, preview.after.defense)}`;
  }
  // 0.11.311：`slotNote` 是面板懒包写在格子上的纯文本（套装 / 强化继承 / 深层档位），
  // 主包只负责转贴——不 import 懒包的任何模块，省字节也不增加首屏依赖。
  function openItemSheet(item, slotNote = "") {
    if (!item || !itemSheet) return;
    sheetItemId = item.id;
    sheetSlotNote = slotNote;
    resetSheetSalvage();
    const isMaterial = item.slot === "material";
    $("itemSheetName").textContent = `${item.name}${item.enhance ? ` +${item.enhance}` : ""}`;
    // 0.11.309：手机没有悬停，桌面上的 title 里那些决策信息（比当前穿戴强多少、穿上后三围）
    // 在详情条里一个都看不到——长按就是为了做「穿不穿」的决定，这里补齐两样。
    const power = effectiveItemPower(item);
    $("itemSheetMeta").textContent = isMaterial ? `材料 ×${item.count || 1}` : `有效战力 ${power}（${sheetCompareText(item, power)}）`;
    const affixText = (item.affixes || []).map((affix) => `${affix.label} +${affix.value}${affix.percent ? "%" : ""}`).join("、");
    $("itemSheetDesc").textContent = [
      item.desc || "",
      affixText ? `词缀：${affixText}` : "",
      sheetPreviewText(item),
      String(slotNote || "")
    ]
      .filter(Boolean)
      .join("　·　");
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
  // 0.11.571：强化 / 商店重铸都会改穿戴装备属性，详情条开着时按最新状态重绘比较与三围预览；
  // 异步落地前若已关条（或条里那件已被穿走 / 拆掉）直接返回，不复活死条。
  function refreshOpenItemSheet() {
    if (itemSheet?.style.display !== "flex") return;
    const item = sheetItem();
    if (item) openItemSheet(item, sheetSlotNote);
  }
  $("itemSheetEquip").addEventListener("click", () => {
    const item = sheetItem();
    closeItemSheet();
    if (item) equipItem(item);
  });
  $("itemSheetSalvage").addEventListener("click", () => handleSalvageIntent());
  $("itemSheetClose").addEventListener("click", closeItemSheet);
  // 0.11.561：拆局广播（重置回职业选择页）时详情条必须走完整关闭流程，
  // 旧实现只在 endRun 摘了 body.sheet-open，inline display 仍是 flex，
  // z-index 26 的旧装备条会盖在职业选择页上，焦点陷阱还把它当作打开态。
  window.addEventListener("oneknife:run-reset", () => closeItemSheet());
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
      openItemSheet(item, slot.dataset.sheetNote);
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
  // 背包格内「拆」（桌面端 pointer:fine 才可见）：不可逆，按元素独立两段式。
  // 0.11.305：同一套两段式也管「拆弱」——批量拆同样不可逆，文案要说清是几件。
  const handleGridSalvage = createTwoStageConfirm({
    selector: "[data-salvage-id],[data-salvage-weak]",
    resolveMessage: (button) =>
      button.dataset.salvageWeak
        ? `再次点击确认：把 ${button.dataset.salvageWeak} 件更弱的装备全部拆解（带套装的已跳过）`
        : "再次点击「拆」确认：返还 1 黑铁矿石与 10% 价值金币，装备会消失",
    // 不传 armedLabel：工厂会把它套用到同一个实例的每颗「拆」按钮上，逐件拆也会被改成「确认全拆？」。
    // 批量按钮的确认态交给 CSS（`.salvage-weak.confirming`），文案在 ::after 里。
    // 0.11.307：批量拆可能把详情条里那件一起拆掉——不关条就会留一张写着已消失装备的死面板
    // （「穿戴/拆解」都点不动），而且世界还停在暂停态。拆之前先收条。
    // 0.11.570：单件「拆」同理（0.11.307 只修了批量分支，桌面侧栏在画布外仍可点格内「拆」，
    // 拆掉条里那件后条照样挂着旧名字/战力、按钮全部失效）；两分支统一先收条再拆。
    onConfirm: (button) => {
      closeItemSheet();
      return button.dataset.salvageWeak ? salvageWeakItems() : salvageItem(button.dataset.salvageId);
    }
  });

  // 装备格强化：不可逆（扣金币 + 可能失败），两段式；报价与失败原因按元素现算。
  const handleEquipEnhance = createTwoStageConfirm({
    selector: "[data-equip-slot]",
    resolveMessage: (button) => {
      const slot = button.dataset.equipSlot;
      const item = state?.player?.equipment?.[slot];
      if (!item) {
        showToast(`${EQUIPMENT_SLOTS[slot]?.label || slot}部位还没有穿戴装备`);
        return "";
      }
      const quote = enhanceQuote(item, state.player.gold, state.inventory || []);
      if (!quote.canEnhance) {
        showToast(quote.reason);
        return "";
      }
      return `再次点击「${EQUIPMENT_SLOTS[slot]?.label || slot}」强化 +${(item.enhance || 0) + 1}：消耗 ${fmtCount(quote.cost)} 金币，成功率 ${Math.round(quote.rate * 100)}%`;
    },
    // 0.11.570：强化会改穿戴装备的有效战力与三围预览；详情条正开着时等懒包强化落地后
    // 按同一条目重绘（条里「比当前穿戴 ±N / 装备后」不能继续显示强化前的旧数）。
    // 0.11.571：与商店重铸共用 refreshOpenItemSheet，避免两处各抄一份漏改。
    onConfirm: (button) => {
      enhanceItem(button.dataset.equipSlot)?.then(refreshOpenItemSheet);
    }
  });

  // 0.8.43：装备槽不再“点一下就扣钱强化”。首次点击只显示报价，3 秒内再点一次才执行，
  // 避免玩家想查看装备时误触强化（旧版单击直接扣金币且可能失败）。
  $("equipmentGrid").addEventListener("click", (event) => {
    const button = event.target.closest("[data-equip-slot]");
    if (!button) return;
    // 0.11.193：强化报价由工厂的 resolveMessage 现算（原来手写一份同款状态机）。
    // 未穿戴 / 报价不通过时 resolveMessage 返回空串，工厂不再往下走——原因 toast 在 resolveMessage 里发。
    handleEquipEnhance(button);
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
  // 0.11.567：暂停中与键盘 F 同口径提示顶层退路（商店浮层保留点交互=关店）。
  $("interactBtn").addEventListener("click", () => {
    if (denyPausedAction(true)) return;
    collectDrops();
  });
  $("shopCard").addEventListener("click", (event) => {
    // 0.11.426：一次买满（data-buy-full 与 data-buy 是两套属性，必须先判 bulk）。
    if (event.target.closest("[data-buy-full]")) return buyGoods("potion-bulk");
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
    // 0.11.571：城镇开店后仍可长按背包开条再滚到重铸按钮；重铸改穿戴属性后条上比较与三围
    // 也得刷新，否则玩家看到「装备后」还是重铸前的旧数。
    const reforgeButton = event.target.closest("[data-reforge]");
    if (reforgeButton) reforgeEquipped(reforgeButton.dataset.reforge)?.then(refreshOpenItemSheet);
    // 0.4.2：词缀锁定芯片（data-reforge-lock="slot:affixIndex"）
    const lockChip = event.target.closest("[data-reforge-lock]");
    if (lockChip) {
      const [slotKey, affixIndex] = lockChip.dataset.reforgeLock.split(":");
      toggleReforgeLock(slotKey, Number(affixIndex));
    }
  });
}
