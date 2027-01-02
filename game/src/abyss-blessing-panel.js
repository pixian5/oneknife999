// 0.10.82 深层祝福三选一面板：只在清层后按需加载。
// 负责三选一流程：渲染卡片、键盘 1/2/3、写回 blessings、重算数值并立即存档。
// 整个流程都在懒包内，主包只保留“何时尝试弹出”的几行调用。
import { drawBlessingChoices, getBlessing, addBlessing, summarizeBlessings } from "./abyss-blessings.js";
import { playerMaxHp } from "./runtime.js";

const CATEGORY_LABELS = { offense: "攻击", defense: "生存", utility: "收益" };
const $ = (id) => document.getElementById(id);
let offering = false;

// 当前卡已叠层数；未知/旧存档由 getBlessing 过滤，这里只读合法 id。
function stacksOf(run, id) {
  return (run?.blessings || []).find((entry) => entry.id === id)?.stacks || 0;
}

function cardHtml(id, index, run) {
  const card = getBlessing(id);
  if (!card) return "";
  const stacks = stacksOf(run, id);
  const next = Math.min(card.maxStacks, stacks + 1);
  return (
    `<button type="button" class="abyss-blessing-card ${card.category}" data-blessing-choice="${card.id}" aria-label="${index + 1} ${card.name}：${card.desc}，当前 ${stacks}/${card.maxStacks} 层">` +
    `<span class="abyss-card-key">${index + 1}</span>` +
    `<span class="abyss-card-glyph">${card.name.slice(0, 1)}</span>` +
    `<span class="abyss-card-copy"><strong>${card.name}</strong><small>${CATEGORY_LABELS[card.category] || "祝福"} · ${stacks}/${card.maxStacks} 层 → ${next}/${card.maxStacks} 层</small><span>${card.desc} / 层</span></span>` +
    `<span class="abyss-card-pick">点击选择</span>` +
    `</button>`
  );
}

// 0.11.322：footer 从「本轮已获得 N 张」升级为「本轮已叠：坚韧×2 · 锋锐×1」。
// 三选一真正要判断的是「再叠哪张」，只报张数看不出已有的组合偏向（例如已经两层坚韧，
// 再拿铁壁就偏生存，拿锋锐才补输出）。名字太多时截到 4 项并报「另 N 种」，避免手机一行塞不下。
function blessingsSummary(run) {
  const entries = (run?.blessings || [])
    .map((entry) => ({ name: getBlessing(entry.id)?.name, stacks: Math.max(0, Number(entry.stacks) || 0) }))
    .filter((entry) => entry.name && entry.stacks);
  if (!entries.length) return "本轮还没有祝福 · 选择后立即存档";
  const head = entries
    .slice(0, 4)
    .map((entry) => `${entry.name}×${entry.stacks}`)
    .join(" · ");
  const rest = entries.length - Math.min(4, entries.length);
  return `本轮已叠：${head}${rest > 0 ? ` · 另 ${rest} 种` : ""} · 选择后立即存档`;
}

// 三选一入口：每 5 层清层后由 main 调用；读档停在“已清层未选卡”时也会补弹。
// 暂停/恢复复用现有暂停按钮与遮罩，避免主包为了传回调再增加首屏字节。
export async function offer(state, floorOverride = 0) {
  const run = state?.abyssRun;
  // 0.11.414：`floorOverride` 由调用方在「触发那一刻」捕下的层数传入。懒包 import 是异步的，
  // 等模块加载完再读 state.abyssFloor 可能已经换层（清层当帧按 T 就会进下一层），
  // 于是 `mapProgress[currentMapId]` 落到新层（未通关）→ 直接 return，这一层的三选一被永久吞掉。
  const floor = Math.max(0, Number(floorOverride || state?.abyssFloor) || 0);
  if (!run || !floor || floor % 5 || Number(run.offerFloor) === floor) return;
  // 通关判定也按「那一层自己的地图 id」查，不再依赖 currentMapId。
  const progress = state.mapProgress?.[`abyss-F${floor}`] || state.mapProgress?.[state.currentMapId];
  if (!progress?.completed || offering) return;
  const choices = drawBlessingChoices({ runSeed: run.seed, floor, blessings: run.blessings });
  // 卡池已满：只记本层，不暂停、不闪一下弹窗。
  if (!choices.length) {
    run.offerFloor = floor;
    $("saveBtn")?.click();
    return;
  }
  offering = true;
  const wasPaused = document.body.classList.contains("paused");
  if (!wasPaused) $("pauseBtn")?.click();
  try {
    const choice = await showAbyssBlessingChoice(run, floor, choices);
    if (state.abyssRun !== run) return;
    run.blessings = addBlessing(run.blessings, choice);
    run.offerFloor = floor;
    // 卡池模块与汇总函数同一个懒 chunk；这里直接重算，主包不再保留 refresh 回调。
    // 0.11.550：最大生命涨幅必须直接用 playerMaxHp() 真值（基础生命 + 装备/套装 × 新倍率，与运行时同源）。
    // 旧写法 round(已取整旧上限 × 新倍率 / 旧倍率) 会二次取整：法师 Lv.41 无装备坚韧 1→2 层
    // round(927×1.24/1.12)=1026，真值 round(828×1.24)=1027，满血选卡后血条永久少 1 点且立即存档也写 1026。
    const beforeMaxHp = playerMaxHp();
    const beforeHp = state.player.hp;
    run.stats = summarizeBlessings(run.blessings);
    const afterMaxHp = playerMaxHp();
    state.player.maxHp = afterMaxHp;
    if (beforeHp > 0) state.player.hp = Math.min(afterMaxHp, beforeHp + Math.max(0, afterMaxHp - beforeMaxHp));
    // 走真实“保存”按钮，复用生产存档链与失败提示；面板打开期间没有其它输入可打断。
    $("saveBtn")?.click();
    // 0.11.323：选完卡立刻刷新「离开深层」格里的丢失张数。区域导航的绘制签名不含祝福数，
    // 玩家站在已清层上不会再触发重绘，不刷就会一直显示选卡前的旧数字。
    void import("./abyss-region.js")
      .then((m) => {
        // 0.11.558：懒包加载期间若已离开深层/重置新档/进入新行程，旧行程的祝福张数不能写进当前离开格。
        if (state?.abyssRun !== run) return;
        const cell = document.querySelector("[data-abyss-leave] .region-progress");
        if (cell) cell.textContent = m.abyssLeaveLossText(run.blessings);
      })
      .catch(() => {});
  } catch (error) {
    console.error("[oneknife999] 深层祝福面板失败", error);
  } finally {
    offering = false;
    if (!wasPaused) $("pauseOverlay")?.click();
  }
}

// 显示三选一并等待玩家选择；返回选中的卡 id，卡池已满时返回 null。
// 面板不提供关闭/跳过：清层奖励必须选 1 张，避免误触 Escape 把祝福丢掉。
function showAbyssBlessingChoice(run, floor, presetChoices = null) {
  const modal = $("abyssBlessingModal");
  const list = $("abyssBlessingCards");
  if (!modal || !list) return Promise.resolve(null);
  const choices = presetChoices || drawBlessingChoices({ runSeed: run.seed, floor, blessings: run.blessings });
  if (!choices.length) return Promise.resolve(null);
  $("abyssBlessingTitle").textContent = `第 ${floor} 层 · 三选一`;
  $("abyssBlessingMeta").textContent = blessingsSummary(run);
  list.innerHTML = choices.map((id, index) => cardHtml(id, index, run)).join("");
  modal.classList.remove("hidden");
  // 焦点给第一张卡，键盘/读屏用户不需要先找按钮。
  list.querySelector("[data-blessing-choice]")?.focus({ preventScroll: true });

  return new Promise((resolve) => {
    let done = false;
    const finish = (id) => {
      if (done) return;
      done = true;
      window.removeEventListener("keydown", onKey, true);
      list.removeEventListener("click", onClick);
      modal.classList.add("hidden");
      list.innerHTML = "";
      resolve(id || null);
    };
    const onClick = (event) => {
      const button = event.target.closest?.("[data-blessing-choice]");
      if (button) finish(button.dataset.blessingChoice);
    };
    const onKey = (event) => {
      if (event.repeat) return;
      if (event.key === "Escape") {
        // 捕获阶段拦截，不能让 input.js 的全局 Escape 把游戏恢复并关掉暂停。
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      const index = Number(event.key);
      if (!Number.isInteger(index) || index < 1 || index > choices.length) return;
      event.preventDefault();
      event.stopPropagation();
      finish(choices[index - 1]);
    };
    window.addEventListener("keydown", onKey, true);
    list.addEventListener("click", onClick);
  });
}
