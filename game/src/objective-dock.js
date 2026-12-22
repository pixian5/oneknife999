// 0.11.202：极矮画布档的「目标卡停靠」。
//
// 背景：320×480 竖屏画布只有 302×69，480×320 横屏只有 462×122，
// 而地图目标卡（#mapObjective）是画布内的绝对定位浮层：
//   · 320×480：卡 290×67.6，压住画布 87.7%（完成态还多一行 44 高的「前往出口」）；
//   · 360×640：330×67.6，压住 35.3%；
//   · 480×320：286×83，压住 42.2%；
// 玩家、怪物、掉落都在这块被压住的位置。
//
// 处理（取「收成地图栏内的单行进度」方向）：
//   1) 极矮档把目标卡搬到 .map-header（区域标题那条地图栏）右端，变成单行进度，画布零遮挡；
//   2) 完成态的「前往出口」按钮不塞回卡内（会撑高地图栏），改为画布右下角 46×44 浮键，触屏命中区 ≥44；
//   3) 断点不再匹配时（旋转 / 拉大窗口）把卡和按钮放回原位置，行为与改动前一致。
//
// 为什么用 JS 搬 DOM 而不是纯 CSS：.map-objective 的父节点是带 overflow:hidden 的 .canvas-wrap，
// 纯 CSS 无法把绝对定位元素移出祖先的裁剪区。
const DOCK_QUERIES = [
  // 竖屏窄矮档（320×480、360×640、320×568 等）
  "(max-width:400px) and (max-height:680px) and (orientation:portrait)",
  // 手机横屏矮档（480×320、640×360、844×390 等）
  "(max-width:1000px) and (max-height:520px) and (orientation:landscape)"
];

// 把目标卡放回画布内的原位置：紧随首领情报卡之后（与 index.html 的静态顺序一致），
// 这样 .boss-alert.hidden + .map-objective 这类相邻兄弟选择器仍然生效。
// alert 是最后一个子节点时 nextSibling 为 null，insertBefore 等价 appendChild。
function restoreCard(card, wrap) {
  const alert = wrap.querySelector("#bossAlert");
  wrap.insertBefore(card, alert ? alert.nextSibling : wrap.firstChild);
}

// 按当前视口把目标卡 / 出口按钮在「画布内浮层」与「地图栏单行 + 画布右下浮键」之间搬动。
// 幂等：状态已正确时不做任何 DOM 操作，可以在 resize / 媒体查询变化时反复调用。
function syncObjectiveDock() {
  const card = document.getElementById("mapObjective");
  const btn = document.getElementById("travelBtn");
  if (!card || !btn) return;
  const wrap = document.querySelector(".canvas-wrap");
  const header = document.querySelector(".map-header");
  if (!wrap || !header) return;

  const dock = DOCK_QUERIES.some((query) => window.matchMedia(query).matches);
  const cardInHeader = card.parentElement === header;
  const btnInWrap = btn.parentElement === wrap;

  if (dock) {
    if (!cardInHeader) header.appendChild(card);
    if (!btnInWrap) wrap.appendChild(btn);
  } else {
    if (cardInHeader) restoreCard(card, wrap);
    if (btnInWrap) card.appendChild(btn);
  }
  card.classList.toggle("objective-docked", dock);
  btn.classList.toggle("travel-float", dock);
}

// 挂载：立即同步一次，再监听两个断点的进出；window.resize 兜底（部分浏览器
// matchMedia 变化事件在旋转屏幕时不稳定）。
export function initObjectiveDock() {
  // 懒包标记：UI 用例靠它判断搬 DOM 逻辑已就位（首屏不加载本模块）。
  document.documentElement.dataset.objectiveDock = "1";
  syncObjectiveDock();
  DOCK_QUERIES.forEach((query) => {
    const mql = window.matchMedia(query);
    if (mql.addEventListener) mql.addEventListener("change", syncObjectiveDock);
    else if (mql.addListener) mql.addListener(syncObjectiveDock); // 老 Safari 兜底
  });
  window.addEventListener("resize", syncObjectiveDock);
}
