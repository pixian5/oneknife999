import {
  E as e,
  S as a,
  l as t,
  a as s,
  s as r,
  b as n,
  L as o,
  c as l,
  d as i,
  C as c,
  e as p,
  A as d,
  f as u,
  g as m,
  k as h,
  $ as y,
  p as f,
  h as g,
  i as v,
  t as b,
  m as k,
  j as x,
  r as M,
  u as w,
  n as $,
  o as L,
  q as T,
  v as S,
  w as E,
  x as R,
  y as I,
  z as F,
  B as H,
  D as A,
  F as C,
  G as P,
  H as B,
  T as N,
  I as D,
  J as z,
  K as q,
  M as j,
  N as _,
  O as G,
  P as O,
  Q as W,
  R as V,
  U,
  V as K,
  W as X,
  X as Y,
  Y as Z,
  Z as J,
  _ as Q,
  a0 as ee,
  a1 as ae,
  a2 as te,
  a3 as se,
  a4 as re,
  a5 as ne,
  a6 as oe,
  a7 as le,
  a8 as ie,
  a9 as ce,
  aa as pe,
  ab as de,
  ac as ue,
  ad as me,
  ae as he,
  af as ye,
  ag as fe,
  ah as ge,
  ai as ve,
  aj as be,
  ak as ke,
  al as xe,
  am as Me,
  an as we,
  ao as $e,
  ap as Le,
  aq as Te,
  ar as Se,
  as as Ee,
  at as Re,
  au as Ie,
  av as Fe,
  aw as He,
  ax as Ae,
  ay as Ce,
  az as Pe,
  aA as Be,
  aB as Ne,
  aC as De,
  aD as ze,
  aE as qe,
  aF as je,
  aG as _e,
  aH as Ge,
  aI as Oe,
  aJ as We,
  aK as Ve,
  aL as Ue,
  aM as Ke,
  aN as Xe,
  aO as Ye,
  aP as Ze,
  aQ as Je,
  aR as Qe,
  aS as ea,
  aT as aa,
  aU as ta,
  aV as sa,
  aW as ra,
  aX as na,
  aY as oa,
  aZ as la,
  a_ as ia,
  a$ as ca,
  b0 as pa,
  b1 as da,
  b2 as ua,
  b3 as ma,
  b4 as ha,
  b5 as ya,
  b6 as fa,
  b7 as ga,
  b8 as va,
  b9 as ba,
  ba as ka,
  bb as xa,
  bc as Ma,
  bd as wa,
  be as $a,
  bf as La,
  bg as Ta,
  bh as Sa,
  bi as Ea,
  bj as Ra,
  bk as Ia,
  bl as Fa,
  bm as Ha,
  bn as Aa,
  bo as Ca,
  bp as Pa,
  bq as Ba,
  br as Na,
  bs as Da,
  bt as za,
  bu as qa,
  bv as ja,
  bw as _a,
  bx as Ga,
  by as Oa
} from "./vendor.js";
import "./chunks/start-map.js";
const Wa = Object.freeze({ normal: "normal", elite: "elite", boss: "boss" }),
  Va = new Set(Object.values(Wa)),
  Ua = Object.freeze({
    tierDurations: Object.freeze({ normal: 1, elite: 0.6, boss: 0.3 }),
    defaultDuration: 1,
    wakeCooldown: 0.35,
    maxDuration: 10
  });
function Ka(e, a = Ua.defaultDuration, t = "麻痹") {
  if (!e || !1 === e.alive) return 0;
  const s = Math.min(Ua.maxDuration, Math.max(0, Number(a) || 0));
  if (s <= 0) return 0;
  const r = Math.max(0, Number(e.paralyzedTimer) || 0),
    n = Math.max(r, s);
  return (
    (e.paralyzedTimer = n),
    s >= r && (e.paralyzedSource = t),
    (e.windup = 0),
    (e.windupTotal = 0),
    (e.attackCooldown = Math.max(Number(e.attackCooldown) || 0, Ua.wakeCooldown)),
    (e.moving = !1),
    n
  );
}
function Xa(e) {
  return (Number(e?.paralyzedTimer) || 0) > 0;
}
let Ya = null,
  Za = null,
  Ja = null,
  Qa = null,
  et = null,
  at = 0;
const tt = [8e3, 15e3, 3e4];
let st = !1;
async function rt() {
  if (Qa && !st) {
    ((st = !0), clearTimeout(et), (et = null), Ja && ((Ja.disabled = !0), (Ja.textContent = "重试中…")));
    try {
      await Qa();
    } catch (e) {
      return (
        (st = !1),
        Ja && ((Ja.disabled = !1), (Ja.textContent = "重试")),
        Za && (Za.textContent = "仍然失败，请检查网络后再试，或刷新页面（F5）"),
        console.warn("[oneknife999] 重试仍然失败：", e),
        void nt()
      );
    }
    st = !1;
  }
}
function nt() {
  if (at >= tt.length) return;
  const e = tt[at];
  ((at += 1), clearTimeout(et), (et = setTimeout(() => rt(), e)));
}
function ot(e, a) {
  const t =
    Ya && Ya.isConnected
      ? Ya
      : "undefined" == typeof document
        ? null
        : ((Ya = document.createElement("div")),
          (Ya.id = "loadRetryBanner"),
          Ya.setAttribute("role", "alert"),
          (Ya.hidden = !0),
          (Ya.style.cssText = [
            "position:fixed",
            "left:50%",
            "bottom:calc(16px + env(safe-area-inset-bottom, 0px))",
            "transform:translateX(-50%)",
            "z-index:60",
            "display:flex",
            "align-items:center",
            "gap:10px",
            "max-width:min(420px,calc(100vw - 24px))",
            "padding:10px 12px",
            "border:1px solid rgba(231,179,107,0.55)",
            "border-radius:8px",
            "background:rgba(23,36,42,0.98)",
            "box-shadow:0 12px 30px rgba(0,0,0,0.45)",
            "color:#f0c98e",
            "font-size:12px",
            "line-height:1.5"
          ].join(";")),
          (Za = document.createElement("span")),
          (Za.id = "loadRetryText"),
          (Ja = document.createElement("button")),
          (Ja.type = "button"),
          (Ja.id = "loadRetryBtn"),
          (Ja.textContent = "重试"),
          (Ja.style.cssText = [
            "flex:0 0 auto",
            "min-width:64px",
            "min-height:44px",
            "padding:0 14px",
            "border:1px solid rgba(231,179,107,0.65)",
            "border-radius:6px",
            "background:rgba(231,179,107,0.16)",
            "color:#f6d9ac",
            "font:inherit",
            "font-size:13px",
            "cursor:pointer"
          ].join(";")),
          Ja.addEventListener("click", () => rt()),
          Ya.append(Za, Ja),
          document.body.appendChild(Ya),
          Ya);
  t &&
    ((Qa = "function" == typeof a ? a : null),
    Za && (Za.textContent = String(e || "资源加载失败")),
    Ja && ((Ja.disabled = !Qa), (Ja.textContent = "重试"), (Ja.hidden = !Qa)),
    (t.hidden = !1),
    (at = 0),
    (st = !1),
    lt(),
    nt());
}
function lt() {
  if ("undefined" == typeof document) return;
  const e = document.documentElement;
  if (!Ya || Ya.hidden) return void e.style.setProperty("--sheet-bottom", "0px");
  const a = Ya.getBoundingClientRect();
  e.style.setProperty("--sheet-bottom", `${Math.round(window.innerHeight - a.top + 8)}px`);
}
function it() {
  ((Qa = null), (st = !1), (at = 0), clearTimeout(et), (et = null), Ya && (Ya.hidden = !0), lt());
}
"undefined" != typeof window &&
  window.addEventListener("online", () => {
    Ya && !Ya.hidden && rt();
  });
const ct = document.querySelector("#gameCanvas");
let pt = null,
  dt = null,
  ut = 0,
  mt = !1,
  ht = !1,
  yt = 1,
  ft = null;
const gt = [],
  vt = {
    logs: [],
    texts: [],
    sparks: [],
    renderAll: null,
    renderTarget: !1,
    renderPlayer: !1,
    renderInventory: null,
    renderTravelConfirm: null
  };
function bt() {
  if (!ct) return !1;
  const e = ct.getBoundingClientRect(),
    a = e.width || window.innerWidth || 1,
    t = e.height || window.innerHeight || 1,
    s = Math.min(window.devicePixelRatio || 1, 1),
    r = Math.floor(a * s),
    n = Math.floor(t * s);
  return ((ct.width === r && ct.height === n) || ((ct.width = r), (ct.height = n)), (ht = !0), !0);
}
function kt(e) {
  const a = String(e ?? "");
  if (!a) return;
  const t = "undefined" != typeof document ? document.getElementById("toast") : null;
  t
    ? ((t.textContent = a),
      t.classList.add("show"),
      ft && clearTimeout(ft),
      (ft = setTimeout(() => {
        (t.classList.remove("show"), (ft = null));
      }, 1800)))
    : gt[gt.length - 1] !== a && gt.push(a);
}
function xt() {
  if (dt) return dt;
  const e = () => (ut ? import(`./chunks/render.js?renderRetry=${ut}`) : import("./chunks/render.js"));
  return (
    (dt = e()
      .catch((a) => {
        if (ut) throw a;
        return ((ut += 1), console.warn("[oneknife999] 绘制模块首次加载失败，带 query 重试一次：", a), e());
      })
      .then(
        (e) => (
          (pt = e),
          (mt = !0),
          e.setViewZoom(yt),
          e.syncCanvasSize(),
          (ht = !0),
          it(),
          (function () {
            for (const e of vt.logs) pt.log(e.message, e.type);
            vt.logs.length = 0;
            for (const e of vt.texts) pt.textAt(e.message, e.x, e.y, e.color, e.size);
            vt.texts.length = 0;
            for (const e of vt.sparks) pt.spark(e.x, e.y, e.color, e.count);
            ((vt.sparks.length = 0),
              vt.renderInventory && pt.renderInventory(),
              vt.renderTravelConfirm && pt.renderTravelConfirm(vt.renderTravelConfirm.pending),
              vt.renderTarget && pt.renderTarget(),
              vt.renderPlayer && pt.renderPlayer(),
              vt.renderAll && pt.renderAll(vt.renderAll),
              (vt.renderInventory = null),
              (vt.renderTravelConfirm = null),
              (vt.renderTarget = !1),
              (vt.renderPlayer = !1),
              (vt.renderAll = null));
            for (const e of gt.splice(0)) pt.showToast(e);
          })(),
          window.dispatchEvent(new Event("oneknife:render-ready")),
          e
        )
      )
      .catch((e) => {
        throw (
          (dt = null),
          (ut += 1),
          console.warn("[oneknife999] 绘制模块加载失败：", e),
          kt("画面加载失败：请刷新页面（F5）后重试"),
          ot("画面加载失败", () =>
            xt().then(() => {
              (it(), kt("画面已恢复"));
            })
          ),
          window.__oneknifeShowBootError?.("渲染模块加载失败，请检查网络后重试。"),
          e
        );
      })),
    dt
  );
}
function Mt(e) {
  if (mt) return pt.canvasPoint(e);
  const a = ct?.getBoundingClientRect?.() || { left: 0, top: 0 };
  return { x: e.clientX - a.left, y: e.clientY - a.top };
}
function wt() {
  if (mt) {
    const e = pt.syncCanvasSize();
    return ((ht = !0), e);
  }
  return bt();
}
function $t() {
  return mt ? pt.getViewZoom() : yt;
}
function Lt() {
  return mt ? pt.getViewScale() : 1;
}
function Tt(e, a = !1) {
  if (mt) return pt.showToast(e, a);
  kt(e);
}
function St(e, a = "") {
  if (mt) return pt.log(e, a);
  (vt.logs.push({ message: e, type: a }), vt.logs.length > 40 && vt.logs.shift());
}
function Et(e, a, t, s = "#eef3f4", r = 13) {
  if (mt) return pt.textAt(e, a, t, s, r);
  (vt.texts.push({ message: e, x: a, y: t, color: s, size: r }), vt.texts.length > 40 && vt.texts.shift());
}
function Rt(e, a, t, s = 8) {
  if (mt) return pt.spark(e, a, t, s);
  (vt.sparks.push({ x: e, y: a, color: t, count: s }), vt.sparks.length > 40 && vt.sparks.shift());
}
function It() {
  return mt ? pt.floatYAboveNameplate(...arguments) : -22;
}
function Ft() {
  return mt ? pt.floatYAbovePlayer(...arguments) : -30;
}
function Ht(e = {}) {
  if (mt) return pt.renderAll(e);
  vt.renderAll = e;
}
function At() {
  mt ? pt.renderPlayer() : (vt.renderPlayer = !0);
}
function Ct() {
  mt ? pt.renderInventory() : (vt.renderInventory = !0);
}
function Pt(e = null) {
  mt ? pt.renderTravelConfirm(e) : (vt.renderTravelConfirm = { pending: e });
}
function Bt() {
  mt && pt.renderKeybindPanel();
}
function Nt(e) {
  return mt ? pt.spriteHeight(e) : e?.boss ? 150 : 70;
}
const Dt = `${a}-backup`,
  zt = `${a}-corrupt`,
  qt = 262144;
let jt = null,
  _t = null,
  Gt = !1,
  Ot = null,
  Wt = null,
  Vt = 0;
function Ut(e) {
  Ot = "function" == typeof e ? e : null;
}
function Kt(e, a) {
  const t = Date.now();
  if (!(t - Vt < 5e3)) {
    Vt = t;
    try {
      Wt?.(e, a);
    } catch {}
  }
}
function Xt(e, a) {
  if (!e) return { ok: !1, issue: "empty", source: a };
  try {
    const t = JSON.parse(e);
    if (!t || !c[t.classId]) return { ok: !1, issue: "readRejected", parsed: t, source: a };
    const s = Zt(t);
    return s ? { ok: !0, result: s, parsed: t, source: a } : { ok: !1, issue: "migrateFailed", parsed: t, source: a };
  } catch (e) {
    return { ok: !1, issue: "parseFailed", error: e, source: a };
  }
}
const Yt = {
  2: (e) => ((e.player ||= {}), (e.player.migrationLevelFloor = Math.max(1, Number(e.player.level) || 1)), e),
  3: (a) => {
    a.player ||= {};
    const t = { ...(a.equipment || a.player.equipment || {}) };
    for (const a of e) t[a] = t[a] || null;
    ((a.equipment = t), (a.player.equipment = t));
    const s = Math.max(1, Number(a.player.level) || 1);
    return (
      (a.player.skillPoints = Math.max(0, (s - 1) * p.pointsPerLevel)),
      (a.player.skillLevels = [0, 0, 0, 0, 0, 0]),
      (a.player.sin = 0),
      a
    );
  }
};
function Zt(e) {
  if (!e || "object" != typeof e) return null;
  let a = Number(e.saveVersion) || 2;
  if (a > 4) return null;
  const t = a;
  let s = !1;
  for (; a < 4;) {
    const t = Yt[a];
    if (!t) return null;
    ((e = t(e)), (a += 1), (s = !0));
  }
  return ((e.saveVersion = 4), (e.abyssRun = as(e.abyssRun)), { saved: e, migrated: s, fromVersion: t });
}
function Jt() {
  if (!r) return null;
  try {
    const e = Object.fromEntries(Object.entries(r.mapProgress || {}).filter(([e]) => !e.startsWith("abyss-")));
    r.currentMapId?.startsWith("abyss-") && r.mapProgress?.[r.currentMapId] && (e[r.currentMapId] = r.mapProgress[r.currentMapId]);
    const a = r.abyssRun,
      t = a ? { seed: a.seed, blessings: a.blessings || [], ...(a.offerFloor && { offerFloor: a.offerFloor }) } : null;
    return JSON.stringify({
      saveVersion: 4,
      currentMapId: r.currentMapId,
      classId: r.classId,
      player: r.player,
      inventory: r.inventory || [],
      equipment: r.player.equipment,
      mapProgress: e,
      bestiary: r.bestiary || {},
      difficulty: r.difficulty || "normal",
      abyssBest: r.abyssBest || 0,
      abyssFloor: r.abyssFloor || 0,
      abyssRun: t
    });
  } catch (e) {
    return (n("save", "serializeFailed", { message: String(e && e.message ? e.message : e) }), null);
  }
}
function Qt() {
  if (Gt) return (Kt("futureVersion", null), !1);
  let e = Jt();
  if (!e) return (Kt("serializeFailed", null), !1);
  if (Ot)
    try {
      const a = Ot(e);
      if (!1 === a) return (Kt("externalNewer", null), !1);
      "string" == typeof a && a && (e = a);
    } catch (e) {
      return (t("save", "guardError", { message: String(e) }), Kt("writeFailed", e), !1);
    }
  try {
    const n = _t;
    if ((localStorage.setItem(a, e), (_t = e), n && n !== e && n.length <= qt))
      try {
        localStorage.setItem(Dt, n);
      } catch (e) {
        t("save", "backupFailed", { message: String(e && e.message ? e.message : e) });
      }
    return (s("save", "write", { bytes: e.length, map: r.currentMapId, level: r.player.level }), !0);
  } catch (e) {
    const a = (function (e) {
      const a = String(e?.name || ""),
        t = Number(e?.code);
      return "QuotaExceededError" === a || "NS_ERROR_DOM_QUOTA_REACHED" === a || 22 === t || 1014 === t;
    })(e)
      ? "quota"
      : "writeFailed";
    return (n("save", "writeFailed", { reason: a, message: String(e && e.message ? e.message : e) }), Kt(a, e), !1);
  }
}
const es = (e, a = 64) => ("string" == typeof e ? e.replace(/[<>&"']/g, "").slice(0, a) : "");
function as(e) {
  if (!e || "object" != typeof e) return null;
  const a = Math.floor(Number(e.seed));
  if (!Number.isFinite(a) || a <= 0) return null;
  const t = new Map(),
    s = Array.isArray(e.blessings) ? e.blessings : [];
  for (const e of s.slice(0, 20)) {
    const a = "string" == typeof e ? e : e?.id;
    if ("string" != typeof a || !/^[a-z][a-z0-9_-]{0,23}$/.test(a)) continue;
    const s = Math.min(3, Math.max(0, Math.floor(Number("string" == typeof e ? 1 : e?.stacks) || 0)));
    s && t.set(a, Math.min(3, (t.get(a) || 0) + s));
  }
  const r = Math.min(9999, 0 | e.offerFloor);
  return {
    seed: Math.min(4294967295, a),
    blessings: [...t].slice(0, 10).map(([e, a]) => ({ id: e, stacks: a })),
    ...(r > 0 && { offerFloor: r })
  };
}
const ts = new Set([...e, "consumable", "currency", "material"]),
  ss = { power: 1e5, value: 1e6, amount: 9999999, enhance: 15, blessing: 100, count: 999999 };
function rs(e) {
  if (!e || "object" != typeof e) return null;
  const a = { ...e };
  if (void 0 !== e.slot && !ts.has(String(e.slot))) return null;
  ((a.id = es(e.id, 80) || `imported-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`),
    (a.name = es(e.name, 40) || "未知物品"),
    (a.desc = es(e.desc, 200)),
    (a.glyph = es(e.glyph, 4)),
    (a.source = es(e.source, 40)),
    (a.color = /^#[0-9a-fA-F]{6}$/.test(String(e.color)) ? e.color : "#78b6ec"),
    (a.slot = e.slot),
    (a.setKey = es(e.setKey, 12)));
  for (const t of ["power", "value", "amount", "enhance", "blessing", "count"]) {
    if (void 0 === e[t]) continue;
    const s = Number(e[t]);
    a[t] = Number.isFinite(s) ? Math.max(0, Math.min(ss[t], Math.round(s))) : 0;
  }
  return (
    Array.isArray(e.affixes) &&
      (a.affixes = e.affixes
        .slice(0, 4)
        .map((e) =>
          e && "object" == typeof e
            ? {
                ...e,
                group: es(e.group, 12),
                key: es(e.key, 20),
                label: es(e.label, 12),
                value: Math.max(0, Math.min(999, Math.round(Number(e.value) || 0)))
              }
            : null
        )
        .filter(Boolean)),
    a
  );
}
const ns = 999999;
function os(a) {
  if (!a || "object" != typeof a) return a;
  const t = { ...a, player: { ...(a.player || {}) } };
  Array.isArray(a.inventory) && (t.inventory = a.inventory.map(rs).filter(Boolean));
  const s = {},
    r = a.equipment ?? a.player?.equipment ?? {};
  for (const a of e) s[a] = rs(r[a]);
  ((t.equipment = s),
    t.player.equipment && (t.player.equipment = s),
    (t.abyssBest = Math.max(0, Math.min(9999, Math.floor(Number(a.abyssBest) || 0)))),
    (t.abyssFloor = Math.max(0, Math.min(t.abyssBest, Math.floor(Number(a.abyssFloor) || 0)))),
    (t.abyssRun = as(a.abyssRun)));
  const n = (e, a, t, s = a) => {
      const r = Number(e);
      return Number.isFinite(r) ? Math.max(a, Math.min(t, Math.round(r))) : s;
    },
    o = t.player,
    l = (e, a, t) => {
      void 0 !== o[e] && (o[e] = n(o[e], a, t));
    };
  return (
    l("gold", 0, 9999999),
    l("level", 1, 60),
    l("exp", 0, 9999999),
    l("hp", 0, ns),
    l("maxHp", 1, ns),
    l("marks", 0, 999999),
    l("potion", 0, 999),
    l("reforgeScroll", 0, 999),
    l("skillPoints", 0, 99),
    Array.isArray(o.skillLevels) && (o.skillLevels = o.skillLevels.slice(0, 6).map((e) => n(e, 0, 99))),
    Array.isArray(o.abyssDeathLog)
      ? ((o.abyssDeathLog = o.abyssDeathLog
          .filter((e) => Array.isArray(e) && e.length >= 2)
          .map((e) => [
            Math.floor(Number(e[0])),
            String(e[1] ?? "")
              .trim()
              .slice(0, 24)
          ])
          .filter((e) => e[0] >= 1 && e[0] <= 9999 && e[1])
          .slice(-400)),
        o.abyssDeathLog.length || delete o.abyssDeathLog)
      : delete o.abyssDeathLog,
    t
  );
}
const ls = {
    腐烬矿工: { attack: "heavy", passives: [] },
    赤牙猎犬: { attack: "multi", passives: ["enrageLowHp"] },
    裂脊尸卫: { attack: "charge", passives: ["firstHitReduce"] },
    灰烬侦察者: { attack: "ranged", passives: ["packHunt"] },
    灰鬃狼: { attack: "charge", passives: ["packHunt"] },
    林皮蛛: { attack: "normal", passives: ["poison", "slow"] },
    松鸦盗: { attack: "ranged", passives: ["firstHitReduce"] },
    枯木菇人: { attack: "normal", passives: ["lowHpReduce"], onDeath: "deathPoison" },
    黑岩矿工: { attack: "heavy", passives: [] },
    落石魔: { attack: "heavy", passives: ["lowHpReduce"] },
    矿脉蝙蝠: { attack: "charge", passives: ["stun"] },
    腐毒僵尸: { attack: "normal", passives: ["poison", "resourceDrain"] },
    赤砂蝎: { attack: "normal", passives: ["poison"] },
    沙虫: { attack: "charge", passives: ["firstHitReduce"] },
    沙盗斥候: { attack: "multi3", passives: [] },
    枯骨游魂: { attack: "ranged", passives: ["firstHitReduce"] },
    腐烬战奴: { attack: "heavy", passives: ["lowHpReduce"] },
    赤牙猎兽: { attack: "charge", passives: ["enrageLowHp"] },
    残甲尸兵: { attack: "heavy", passives: ["lethalSave"] },
    荒道斥候: { attack: "ranged", passives: ["packHunt"] },
    潮骨水鬼: { attack: "sweep", passives: ["slow"] },
    蓝鳞海妖: { attack: "normal", passives: ["resourceDrain", "firstHitReduce"] },
    礁甲兽: { attack: "charge", passives: ["firstHitReduce"] },
    逐浪刀客: { attack: "multi3", passives: [] },
    石俑卫: { attack: "sweep", passives: [] },
    龙脉毒虫: { attack: "normal", passives: ["poison"] },
    铜甲尸: { attack: "heavy", passives: ["meleeReflect"] },
    寻宝恶徒: { attack: "ranged", passives: ["packHunt"] },
    霜牙狼: { attack: "charge", passives: ["slow", "packHunt"] },
    冻尸兵: { attack: "normal", passives: ["slow", "lowHpReduce"] },
    冰壳魔: { attack: "sweep", passives: ["shieldCycle"] },
    雪原猎手: { attack: "ranged", passives: ["blind"] },
    熔岩奴: { attack: "heavy", passives: ["poison", "meleeReflect"] },
    火翼魔: { attack: "charge", passives: ["packHunt"] },
    焦骨卫: { attack: "heavy", passives: ["lowHpDamageUp"] },
    炼狱行刑者: { attack: "pull", passives: ["lowHpDamageUp"] },
    摄魂鬼: { attack: "ranged", passives: ["blind", "resourceDrain"] },
    冥甲尸: { attack: "heavy", passives: ["poison", "packHunt"] },
    渡魂妖: { attack: "ranged", passives: [] },
    黄泉守卫: { attack: "sweep", passives: ["potionLock"] },
    遗迹傀儡: { attack: "heavy", passives: ["shieldCycle", "stun"] },
    雷羽妖: { attack: "ranged", passives: [] },
    巡天卫: { attack: "normal", passives: ["packHunt"] },
    断界法师: { attack: "ranged", passives: [] },
    陨晶兽: { attack: "charge", passives: ["lowHpReduce"] },
    虚空影: { attack: "normal", passives: ["blind"] },
    星骸兵: { attack: "multi3", passives: [], onDeath: "deathRevive" },
    禁区猎杀者: { attack: "ranged", passives: ["enrageLowHp"] },
    堕神卫: { attack: "heavy", passives: ["shieldCycle"] },
    战场怨魂: { attack: "ranged", passives: ["packHunt"] },
    破军修罗: { attack: "multi3", passives: ["rageStack"] },
    魔血骑: { attack: "charge", passives: ["lowHpDamageUp"] },
    禁卫: { attack: "sweep", passives: [] },
    金甲尸王: { attack: "heavy", passives: [] },
    镇国妖师: { attack: "ranged", passives: ["skillLock"] },
    不灭战魂: { attack: "heavy", passives: ["lowHpDamageUp"] },
    荒原战狼: { attack: "charge", passives: ["packHunt"] },
    断刃老兵: { attack: "heavy", passives: ["lethalSave"] },
    铁屑蜥蜴: { attack: "normal", passives: ["firstHitReduce"] },
    铁锈傀儡: { attack: "heavy", passives: ["lowHpReduce"] },
    焦土鸦王: { attack: "ranged", passives: ["packHunt"] },
    苍月鲨卫: { attack: "charge", passives: ["enrageLowHp"] },
    礁岩魔龟: { attack: "normal", passives: ["meleeReflect"] },
    沉渊海灵: { attack: "ranged", passives: ["resourceDrain"] },
    深海巨章: { attack: "pull", passives: ["slow"] },
    冰鳞鱼人: { attack: "normal", passives: ["slow"] },
    矿道巨虫: { attack: "charge", passives: ["poison"] },
    矿毒邪蛛: { attack: "normal", passives: ["poison", "slow"] },
    石甲巨像: { attack: "sweep", passives: ["firstHitReduce"] },
    沙魂亡灵: { attack: "ranged", passives: ["blind"] },
    地宫炎蝠: { attack: "charge", passives: ["stun"] },
    寒霜狼卫: { attack: "charge", passives: ["slow", "packHunt"] },
    极地魔狼: { attack: "multi", passives: ["packHunt"] },
    暴雪鹰王: { attack: "ranged", passives: ["blind"] },
    冰川巨兽: { attack: "heavy", passives: ["shieldCycle"] },
    霜苔毒蛙: { attack: "normal", passives: ["poison"] },
    火焰战狼: { attack: "charge", passives: ["enrageLowHp"] },
    烬甲巨虫: { attack: "heavy", passives: ["meleeReflect"] },
    热浪妖: { attack: "sweep", passives: ["poison"] },
    烬焰巫侍: { attack: "ranged", passives: ["skillLock"] },
    熔岩蚁后: { attack: "normal", passives: ["packHunt"] },
    幽冥骑士: { attack: "charge", passives: ["lowHpDamageUp"] },
    白骨射手: { attack: "ranged", passives: [] },
    鬼火妖灵: { attack: "ranged", passives: ["resourceDrain"] },
    噬魂将军: { attack: "sweep", passives: ["potionLock"] },
    幽冥鬼鸮: { attack: "ranged", passives: ["blind"] },
    残破巨像: { attack: "heavy", passives: ["lowHpReduce"] },
    祭坛邪灵: { attack: "ranged", passives: ["skillLock"] },
    雾隐蛟: { attack: "charge", passives: ["blind"] },
    迷雾妖鸟: { attack: "ranged", passives: [] },
    林间鬼鸮: { attack: "ranged", passives: ["stun"] },
    灰烬影狼: { attack: "charge", passives: ["packHunt", "blind"] },
    灰烬魔影: { attack: "normal", passives: ["blind"] },
    黑曜石灵: { attack: "heavy", passives: ["shieldCycle"] },
    灼心魔蝠: { attack: "charge", passives: ["stun"] },
    焦焰飞龙: { attack: "sweep", passives: ["poison"] },
    熔核巨人: { attack: "heavy", passives: ["meleeReflect"] },
    火狱邪龙: { attack: "sweep", passives: ["poison"] },
    熔岩蛇王: { attack: "multi3", passives: ["poison"] },
    虚影刺客: { attack: "normal", passives: ["enrageLowHp", "blind"] },
    灰烬魔像: { attack: "heavy", passives: ["shieldCycle"] },
    玉髓守卫: { attack: "sweep", passives: ["shieldCycle"] },
    藤蔓缚妖: { attack: "pull", passives: ["slow"] },
    苔冠树精: { attack: "normal", passives: ["lowHpReduce"], onDeath: "deathPoison" },
    金纹毒蟒: { attack: "multi", passives: ["poison"] },
    沙丘巨蟒: { attack: "pull", passives: ["poison"] }
  },
  is = {
    poison: { stacks: 1, chance: 0.35 },
    slow: { duration: 1.6, factor: 0.68, chance: 0.4 },
    stun: { duration: 0.5, chance: 0.25 },
    shieldCycle: { cooldown: 8, amount: 0.3 },
    firstHitReduce: { ratio: 0.35 },
    lowHpReduce: { threshold: 0.35, ratio: 0.3 },
    meleeReflect: { ratio: 0.18 },
    lethalSave: { hpRatio: 0.12 },
    enrageLowHp: { threshold: 0.35, damageBonus: 0.2, speedBonus: 0.2 },
    packHunt: { perAlly: 0.08, max: 0.35, range: 260 },
    rageStack: { damagePerStack: 0.05, speedPerStack: 0.06, max: 5 },
    lowHpDamageUp: { maxBonus: 1 },
    deathPoison: { radius: 90, damage: 8, delay: 1.2 },
    deathRevive: { hpRatio: 0.3 },
    blind: { duration: 2, missChance: 0.3 },
    resourceDrain: { ratio: 0.4 },
    potionLock: { duration: 3 },
    skillLock: { duration: 2 }
  },
  cs = [
    ["enrage", "hunt"],
    ["guardian", "hoard"]
  ],
  ps = { chance: 0.12, maxPerMap: 3, minMonsters: 6, hpMult: 1.8, attackMult: 1.15, expMult: 2, goldMult: 2, singleAffixBefore: 20 };
function ds(e) {
  let a = 2166136261;
  const t = String(e);
  for (let e = 0; e < t.length; e += 1) ((a ^= t.charCodeAt(e)), (a = Math.imul(a, 16777619)));
  return (a >>> 0) / 4294967296;
}
function us(e, a = Math.random, t = Object.keys(u)) {
  const s = [],
    r = [...t];
  for (; s.length < e && r.length;) {
    const e = Math.min(r.length - 1, Math.floor(a() * r.length)),
      [t] = r.splice(e, 1);
    cs.some(([e, a]) => (e === t && s.includes(a)) || (a === t && s.includes(e))) || s.push(t);
  }
  return s;
}
function ms(e, a) {
  return Boolean(e?.elite?.affixes?.includes(a));
}
const hs = {
  dust: { damageMult: 0.92 },
  heat: { interval: 5, hpRatio: 0.02 },
  rot: { potionMult: 0.72, healMult: 0.72 },
  storm: { interval: 8, radius: 110, hpRatio: 0.07 },
  tide: { interval: 7, duration: 1.6, factor: 0.65 }
};
var ys = Object.freeze({
  __proto__: null,
  ATTACK_SHAPES: d,
  ECHO_WINDOW: 3,
  ELITE_AFFIXES: u,
  ELITE_MUTEX: cs,
  ELITE_TUNING: ps,
  GUARDIAN_RANGE: 220,
  GUARDIAN_RATIO: 0.3,
  MONSTER_ABILITIES: ls,
  PASSIVE_IDS: {
    poison: "命中叠加中毒层数（毒牙 / 尾针 / 龙毒 / 腐毒抓 / 熔岩拳灼烧同族）",
    slow: "命中降低玩家移速（蛛网 / 霜牙 / 冻刃 / 潮刃 / 残甲冲撞）",
    stun: "命中有概率打断玩家（尖啸 / 机关拳）",
    shieldCycle: "周期获得护盾（寒甲 / 协议护盾 / 堕神甲）",
    firstHitReduce: "首次受到伤害降低（尸甲 / 无形 / 鳞光）",
    lowHpReduce: "低血量时受到伤害降低（冰躯 / 守碑姿态）",
    meleeReflect: "近战命中者受到反伤（铜甲反震 / 炉渣护体）",
    lethalSave: "首次致命伤保留少量生命（残军意志）",
    enrageLowHp: "玩家低血时增伤 / 加速（嗜血追踪 / 血腥嗅觉 / 处决）",
    packHunt: "附近同类越多伤害越高（雪线围猎 / 群猎撕咬 / 战忆 / 死者护佑）",
    rageStack: "命中后越打越快、越打越重（修罗怒）",
    lowHpDamageUp: "自身生命越低伤害越高（不灭斩）",
    deathPoison: "死亡时留下毒区（孢子爆裂）",
    deathRevive: "死亡后短暂复原一次（残星复起）",
    blind: "短暂降低玩家命中 / 隐藏自身轮廓（无名雾 / 雪隐）",
    resourceDrain: "降低玩家资源回复（潮歌 / 摄魂）",
    potionLock: "短暂禁止药水回复（名册封锁）",
    skillLock: "短暂封锁玩家技能冷却（镇国符）"
  },
  PASSIVE_PARAMS: is,
  REFLECT_MAX_HP_RATIO: 0.35,
  SPLIT_TUNING: { hpRatio: 0.35, attackRatio: 0.6, count: 2 },
  THREAT_RULES: hs,
  advanceThreat: function (e, a, t = {}) {
    const s = [];
    if (!e) return s;
    const r = Math.max(0, Number(a) || 0),
      n = Boolean(t.safe),
      o = Math.max(1, Number(t.maxHp) || 1);
    return (
      "heat" === e.id &&
        ((e.heatTimer -= r),
        e.heatTimer <= 0 &&
          ((e.heatTimer += hs.heat.interval), n || s.push({ kind: "heat", amount: Math.max(1, Math.round(o * hs.heat.hpRatio)) }))),
      "storm" === e.id &&
        ((e.stormTimer -= r),
        e.stormTimer <= 0 &&
          ((e.stormTimer += hs.storm.interval),
          n ||
            s.push({
              kind: "storm",
              x: Number(t.playerX) || 0,
              y: Number(t.playerY) || 0,
              radius: hs.storm.radius,
              damage: Math.max(6, Math.round(o * hs.storm.hpRatio))
            }))),
      "tide" === e.id &&
        ((e.tideTimer -= r),
        e.tideTimer <= 0 &&
          ((e.tideTimer += hs.tide.interval), n || s.push({ kind: "tide", duration: hs.tide.duration, factor: hs.tide.factor }))),
      s
    );
  },
  applyDefensePassives: function ({ passives: e, damage: a, ctx: t = {}, random: s = Math.random }) {
    let r = Math.max(1, Math.round(a));
    const n = [];
    for (const a of e || []) {
      const { id: e, params: s } = a;
      if ("firstHitReduce" === e && t.firstHit) ((r = Math.max(1, Math.round(r * (1 - (s.ratio ?? 0.5))))), n.push(e));
      else if ("lowHpReduce" === e && void 0 !== t.hpRatio && t.hpRatio <= (s.threshold ?? 0.35))
        r = Math.max(1, Math.round(r * (1 - (s.ratio ?? 0.3))));
      else if ("meleeReflect" === e && t.melee) continue;
    }
    return { damage: r, consumed: n };
  },
  attackShapeConfig: function (e, { hpRatio: a = 1, rageStacks: t = 0 } = {}) {
    const s = d[e] || d.normal,
      r = is.rageStack,
      n = Math.max(0, Math.min(r.max, Math.floor(Number(t) || 0)));
    return {
      multiHit: Math.max(1, Math.floor(s.multiHit || 1)),
      rangeMult: Number(s.rangeMult) || 1,
      damageMult: (Number(s.damageMult) || 1) * (1 + n * r.damagePerStack),
      knockback: Number(s.knockback) || 0,
      dash: Number(s.dash) || 0,
      windupMult: (Number(s.windupMult) || 1) * Math.max(0.5, 1 - n * r.speedPerStack),
      gateMult: Number(s.gateMult) || 1,
      pulls: "pull" === e,
      hpRatio: a
    };
  },
  createThreatRuntime: function (e) {
    return e && hs[e.id]
      ? { id: e.id, label: e.label || e.id, heatTimer: hs.heat.interval, stormTimer: hs.storm.interval, tideTimer: hs.tide.interval }
      : null;
  },
  echoDamageMult: function (e, a) {
    return ms(e, "echo") ? (!Number.isFinite(a) || a < 0 || a > 3 ? 1 : 1.4) : 1;
  },
  enrageGateMult: function (e) {
    return ms(e, "enrage") && e.hp / Math.max(1, e.maxHp) < 0.2 ? 0.75 : 1;
  },
  enrageMultiplier: function (e, a) {
    const t = (e || []).find((e) => "enrageLowHp" === e.id);
    return t ? (a > (t.params?.threshold ?? 0.4) ? 1 : 1 + (t.params?.damageBonus ?? 0.3)) : 1;
  },
  enrageSpeedMultiplier: function (e, a) {
    const t = (e || []).find((e) => "enrageLowHp" === e.id);
    return t ? (a > (t.params?.threshold ?? 0.4) ? 1 : 1 + (t.params?.speedBonus ?? 0.2)) : 1;
  },
  hasAffix: ms,
  hash01: ds,
  hoardDamageMult: function (e, a, t = ps) {
    return ms(e, "hoard") && a > 140 ? 0.6 : 1;
  },
  huntSpeedMult: function (e, a) {
    return ms(e, "hunt") ? (a < 0.5 ? 1.3 : 1.15) : 1;
  },
  lowHpDamageMultiplier: function (e, a) {
    const t = (e || []).find((e) => "lowHpDamageUp" === e.id);
    return t ? 1 + (t.params?.maxBonus ?? 1) * (1 - Math.max(0, Math.min(1, a))) : 1;
  },
  packHuntMultiplier: function (e, a) {
    const t = (e || []).find((e) => "packHunt" === e.id);
    if (!t) return 1;
    const s = t.params?.perAlly ?? 0.12;
    return 1 + Math.min(t.params?.max ?? 0.5, Math.max(0, a) * s);
  },
  packHuntRange: function (e) {
    const a = (e || []).find((e) => "packHunt" === e.id);
    return a?.params?.range ?? 260;
  },
  pickAffixes: us,
  reflectDamage: function (e, a, { invulnerable: t = 0, maxHp: s = 0 } = {}) {
    if (t > 0) return 0;
    const r = (e || []).find((e) => "meleeReflect" === e.id);
    if (!r) return 0;
    const n = Math.max(0, Math.round(a * (r.params.ratio ?? is.meleeReflect.ratio))),
      o = Number(s) > 0 ? Math.max(1, Math.round(0.35 * Number(s))) : n;
    return Math.min(n, o);
  },
  resolveAbilities: function (e, a = ls, t = is) {
    const s = Object.keys(a).find((a) => e === a || e.endsWith(a)),
      r = (s && a[s]) || { attack: "normal", passives: [] },
      n = (r.passives || []).map((e) => {
        const a = "string" == typeof e ? e : e?.id;
        return { id: a, params: { ...(t[a] || {}), ...("object" == typeof e ? e : {}) } };
      });
    return { base: s, attack: d[r.attack] ? r.attack : "normal", passives: n, onDeath: r.onDeath || null };
  },
  resolveLethalSave: function ({ passives: e, hp: a, maxHp: t = 100, damage: s, usedLethalSave: r }) {
    const n = (e || []).find((e) => "lethalSave" === e.id);
    return !n || r || a <= 0 || s < a || s <= 0
      ? { hp: Math.max(0, a - s), saved: !1 }
      : { hp: Math.max(1, Math.min(a, Math.round(t * (n.params?.hpRatio ?? 0.12)))), saved: !0 };
  },
  resolveOnDeath: function (e, { entity: a, params: t = is }) {
    if ("deathPoison" === e) {
      const e = t.deathPoison;
      return {
        hazard: {
          x: a.x,
          y: a.y,
          r: e.radius,
          damage: e.damage,
          life: e.delay ?? 1.2,
          telegraph: e.delay ?? 1.2,
          snap: !1,
          fade: 0.5,
          attackerLevel: a.level
        }
      };
    }
    return "deathRevive" === e ? { revive: { hpRatio: t.deathRevive.hpRatio } } : {};
  },
  rollBlindMiss: function ({ blindTimer: e = 0, missChance: a = 0 } = {}, t = Math.random) {
    return !(e <= 0 || a <= 0) && t() < a;
  },
  rollElite: function ({ monsterCount: e, order: a, random: t = Math.random, force: s = !1, forceChance: r, affixCount: n }) {
    if (e < ps.minMonsters) return null;
    const o = r ?? ps.chance;
    if (!s && t() >= o) return null;
    const l = us(n ?? (a > ps.singleAffixBefore ? 2 : 1), t);
    return l.length ? { affixes: l, reward: l.includes("hoard") ? "gold" : "material" } : null;
  },
  rollPassive: function (e, a, t = Math.random) {
    const s = (e || []).find((e) => e.id === a);
    if (!s) return { triggered: !1, params: null };
    const r = s.params?.chance;
    return void 0 === r ? { triggered: !0, params: s.params } : { triggered: t() < r, params: s.params };
  },
  seededRandom: function (e) {
    let a = Math.floor(4294967296 * ds(e)) >>> 0;
    return () => {
      a = (a + 1831565813) | 0;
      let e = Math.imul(a ^ (a >>> 15), 1 | a);
      return ((e = (e + Math.imul(e ^ (e >>> 7), 61 | e)) ^ e), ((e ^ (e >>> 14)) >>> 0) / 4294967296);
    };
  },
  threatDamageMultiplier: function (e, a = !1) {
    return !e || "dust" !== e.id || a ? 1 : hs.dust.damageMult;
  },
  threatHealMultiplier: function (e, a = !1) {
    return !e || "rot" !== e.id || a ? 1 : hs.rot.healMult;
  },
  threatPotionMultiplier: function (e, a = !1) {
    return !e || "rot" !== e.id || a ? 1 : hs.rot.potionMult;
  }
});
function fs() {
  if ((r.abyssFloor || 0) > 0) return void Sn();
  const e = $();
  e ? Kr(e) : L().completed ? Sn() : Tt((mt ? pt.objectiveView() : { step: "", title: "", text: "", complete: !1 }).text);
}
const gs = {
    manual: "游戏已暂停：点一下画布上的「已暂停」或按 Esc 继续",
    background: "切到后台时已暂停：按 Esc 或点「已暂停」继续",
    settings: "键位设置开着：按 Esc 或点「关闭」回到战斗",
    panel: "面板开着：按 Esc 或点面板上的「关闭」收起继续",
    shop: "商店开着：按 Esc 或按 F（点「关闭」）离店继续",
    sheet: "物品详情开着：按 Esc 或点「关闭」收起继续"
  },
  vs = ["skillModal", "bestiaryModal", "difficultyModal"];
function bs() {
  r && (vs.some((e) => !y(e).classList.contains("hidden")) ? f.paused || un(!0, "panel") : "panel" === f.reason && un(!1));
}
function ks(e, a) {
  const t = a.y + a.radius * (a.boss ? 0.9 : 0.55),
    s = t - Nt(a) * (a.boss ? 1 : 0.9),
    r = Math.min(t, Math.max(s, e.y));
  return Math.hypot(e.x - a.x, e.y - r) < a.radius + 32;
}
function xs() {
  y("muteBtn").textContent = T() ? "静音中" : "音效";
}
function Ms() {
  const e = $t();
  document.querySelectorAll("[data-view-zoom]").forEach((a) => {
    a.classList.toggle("active", Number(a.dataset.viewZoom) === e);
  });
}
let ws, $s, Ls, Ts, Ss, Es, Rs, Is, Fs, Hs, As, Cs, Ps, Bs, Ns, Ds, zs, qs, js, _s, Gs, Os, Ws, Vs, Us, Ks, Xs, Ys, Zs, Js;
"undefined" != typeof performance && performance.mark && performance.mark("boot:main-body");
let Qs = null;
function er() {
  return (
    Qs ||
    ("undefined" != typeof performance && performance.mark && performance.mark("boot:combat-fetch-start"),
    (Qs = Promise.resolve().then(() => {
      (({
        resolveAbilities: ws,
        attackShapeConfig: $s,
        rollPassive: Ls,
        rollBlindMiss: Ts,
        applyDefensePassives: Ss,
        reflectDamage: Es,
        resolveLethalSave: Rs,
        packHuntMultiplier: Is,
        packHuntRange: Fs,
        lowHpDamageMultiplier: Hs,
        enrageMultiplier: As,
        enrageSpeedMultiplier: Cs,
        resolveOnDeath: Ps,
        PASSIVE_PARAMS: Bs
      } = ys),
        ({
          ELITE_TUNING: Ns,
          GUARDIAN_RANGE: Ds,
          GUARDIAN_RATIO: zs,
          SPLIT_TUNING: qs,
          echoDamageMult: js,
          enrageGateMult: _s,
          hasAffix: Gs,
          hoardDamageMult: Os,
          huntSpeedMult: Ws,
          rollElite: Vs,
          seededRandom: Us
        } = ys),
        ({
          createThreatRuntime: Ks,
          advanceThreat: Xs,
          threatDamageMultiplier: Ys,
          threatPotionMultiplier: Zs,
          threatHealMultiplier: Js
        } = ys),
        "undefined" != typeof performance && performance.mark && performance.mark("boot:combat-fetch-end"));
    })),
    Qs)
  );
}
let ar = null;
async function tr() {
  const e = r?.abyssRun;
  if (!e) return null;
  ar ||= import("./chunks/abyss-blessings-rmNa-NFP.js").catch((e) => {
    throw ((ar = null), e);
  });
  const a = await ar;
  if (r?.abyssRun !== e) return null;
  const t = V(),
    s = r.player.hp;
  e.stats = a.summarizeBlessings(e.blessings);
  const n = V();
  return (s > 0 && (r.player.hp = Math.min(n, s + Math.max(0, n - t))), e.stats);
}
function sr(e) {
  return r?.abyssRun?.stats?.[e] || 1;
}
const rr = "0.11.336",
  nr = (() => {
    if ("undefined" == typeof location) return 0;
    const e = Number(new URLSearchParams(location.search).get("chaseRate"));
    return Number.isFinite(e) && e > 0 ? Math.min(2, e) : 0;
  })();
let or = 0,
  lr = 0,
  ir = null,
  cr = 0;
function pr(e, a, t = e) {
  r.diagnostics || (r.diagnostics = ie());
  const s = r.diagnostics,
    n = Math.max(0, Math.round(a));
  ((s.damage[e] = (s.damage[e] || 0) + n),
    (s.hits[e] = (s.hits[e] || 0) + 1),
    (s.damageSources[t] = (s.damageSources[t] || 0) + n),
    (s.sourceHits[t] = (s.sourceHits[t] || 0) + 1));
}
function dr(e, a, t = 0) {
  (r.diagnostics || (r.diagnostics = ie()), ((r.diagnostics.hazards[e] ||= { spawned: 0, detonated: 0, hit: 0, damage: 0 })[a] += t));
}
function ur(e) {
  const a = [],
    t = Q(r?.difficulty, ee(r?.mapProgress), r?.abyssBest || 0),
    s = r?.abyssFloor > 0 ? be(r.abyssFloor) : { hp: 1, attack: 1 },
    n = r?.abyssFloor > 0 ? { hpMult: 1, atkMult: 1 } : t,
    o = Je.indexOf(e.id) + 1,
    l = Math.max(e.riftFloor ? 0.3 : Ns.chance, t.eChance || 0),
    i = Math.max(Ns.maxPerMap, t.eCap || 0),
    c = e.monsterSpawns.map((a, t) =>
      Vs({
        mapId: e.id,
        index: t,
        monsterCount: e.monsterSpawns.length,
        order: o,
        forceChance: l,
        affixCount: e.riftFloor ? 2 : void 0,
        random: Us(`${e.id}:${t}`)
      })
    );
  if (e.monsterSpawns.length >= Ns.minMonsters && !c.some(Boolean)) {
    const a = Math.floor(e.monsterSpawns.length / 2);
    c[a] = Vs({ mapId: e.id, index: a, monsterCount: e.monsterSpawns.length, order: o, random: Us(`${e.id}:${a}:force`), force: !0 });
  }
  null != e.exclusiveElite?.spawnIndex &&
    e.monsterSpawns[e.exclusiveElite.spawnIndex] &&
    (c[e.exclusiveElite.spawnIndex] = {
      affixes: [...e.exclusiveElite.affixes],
      reward: e.exclusiveElite.reward || "material",
      exclusive: !0,
      title: e.exclusiveElite.name
    });
  const p = e.exclusiveElite ? i - 1 : i;
  let d = 0;
  (c.forEach((e, a) => {
    e && !e.exclusive && ((d += 1), d > p && (c[a] = null));
  }),
    e.monsterSpawns.forEach((t, r) => {
      const o = e.monsterRoster,
        l = e.monsterTypes[o ? o[t[2] % o.length] : t[2]],
        i = Qe({ hp: l.hp * s.hp, attack: l.attack * s.attack }, n),
        p = { ...l, hp: i.hp, attack: i.attack },
        d = ke(e.levelMin + 2 * t[2] + (r % 3), e.levelMin, e.levelMax),
        u = c[r] && !p.deepTuned ? c[r] : null;
      u && ((p.hp = Math.round(p.hp * Ns.hpMult)), (p.attack = Math.round(p.attack * Ns.attackMult)));
      const m = u?.title || null;
      var h;
      a.push({
        id: `mob-${r}`,
        ...p,
        level: d,
        elite: u ? { ...u, title: m } : null,
        controlTier: u ? "elite" : "normal",
        exp: u ? Math.round((p.exp || 0) * Ns.expMult) : p.exp,
        gold: u ? Math.round((p.gold || 0) * Ns.goldMult) : p.gold,
        x: t[0],
        y: t[1],
        maxHp: p.hp,
        respawn: 0,
        alive: !0,
        hitFlash: 0,
        wander: 6 * Math.random(),
        poisonTimer: 0,
        morph: t[2] % 4,
        spawnX: t[0],
        spawnY: t[1],
        patrolRadius: 55 + 50 * Math.random(),
        aggro: !1,
        aggroRange: ea(e.difficulty),
        friendly: !1,
        abilities:
          ((h = ws(p.name)),
          da && ua && ma ? h : { attack: da ? h.attack : "normal", passives: ua ? h.passives : [], onDeath: ma ? h.onDeath : null }),
        usedLethalSave: !1,
        shieldValue: 0,
        rageStacks: 0,
        attackCooldown: he(1.2, 2.9),
        windup: 0,
        windupTotal: qe.normal.windup,
        armorBreakTimer: 0
      });
    }));
  const u = e.boss,
    m = Qe({ hp: u.hp * s.hp, attack: u.attack * s.attack }, n);
  if (
    ((m.attack = aa(r?.abyssFloor, m.attack)),
    a.push({
      id: u.id,
      name: u.name,
      level: e.levelMax + 2,
      color: u.color,
      hp: m.hp,
      maxHp: m.hp,
      attack: m.attack,
      defense: u.defense,
      exp: u.exp,
      gold: u.gold,
      radius: u.radius,
      x: u.x,
      y: u.y,
      alive: !0,
      boss: !0,
      controlTier: "boss",
      friendly: !1,
      hitFlash: 0,
      phase: 1,
      respawn: 0,
      phaseTimer: 0,
      attackCooldown: 0.6,
      windup: 0,
      windupTotal: qe.boss.windup,
      armorBreakTimer: 0,
      specialTimer: ta ? 0.25 : u.specialInterval,
      summonTimer: u.summonInterval || 0,
      rangeWard: u.rangeWard || null
    }),
    "danger" === e.danger || "desolate" === e.danger)
  ) {
    const t = [...e.monsterTypes].sort((e, a) => a.attack - e.attack)[0],
      s = [...e.monsterTypes].sort((e, a) => a.hp - e.hp)[0],
      r = { x: ke((e.townRect.x + u.x) / 2 + 120, 400, 2e3), y: ke((e.townRect.y + u.y) / 2, 200, 1300) };
    a.push({
      id: "npc-wanderer",
      npc: !0,
      controlTier: "normal",
      name: "流浪武者",
      level: e.levelMax,
      color: "#d8e8dc",
      hp: Math.round(1.6 * s.hp),
      maxHp: Math.round(1.6 * s.hp),
      attack: Math.round(0.85 * t.attack),
      defense: s.defense,
      exp: 0,
      gold: Math.round(1.5 * t.gold),
      radius: 18,
      x: r.x,
      y: r.y,
      spawnX: r.x,
      spawnY: r.y,
      patrolRadius: 70,
      alive: !0,
      hitFlash: 0,
      wander: 6 * Math.random(),
      hostile: !1,
      aggro: !1,
      friendly: !1,
      attackCooldown: 0.8,
      windup: 0,
      windupTotal: qe.normal.windup,
      armorBreakTimer: 0,
      respawn: 0
    });
  }
  return a;
}
const mr = 30,
  hr = 2;
function yr() {
  const e = r.player?.equipment?.weapon;
  return [e, ...(r.inventory || []).filter((e) => "weapon" === e?.slot)].reduce((e, a) => Math.max(e, S(a)), 0);
}
function fr(e, a, t, s, o = !1) {
  ((Zn = 0),
    (cr = 0),
    ct.width ||
      (function () {
        if (mt) {
          const e = pt.resizeCanvas();
          return ((ht = !0), e);
        }
        bt();
      })());
  const l = Te[e];
  if (!l) throw (n("map", "loadMissing", { mapId: e }), new Error(`未知地图：${e}`));
  i("map", "loadStart", {
    mapId: e,
    stage: l.stageNumber,
    chapter: l.chapter,
    keepBossHp: o,
    silent: Boolean(s),
    spawn: { x: Math.round(a), y: Math.round(t) },
    difficulty: l.difficulty || null,
    boss: l.boss?.name || null,
    bossAttack: l.boss?.attack ?? null,
    bossHp: l.boss?.hp ?? null
  });
  const c = r.entities;
  if (((r.currentMapId = e), e.startsWith(Se))) {
    (r.abyssRun ||
      ((r.abyssRun = { seed: Date.now() >>> 0 || 1, blessings: [] }),
      (r.player.abyssT0 = r.player.abyssSec = r.player.abyssFloors = 0),
      (r.player.abyssDeathsAt = r.player.deaths || 0)),
      r.abyssRun.blessings?.length && !r.abyssRun.stats && tr());
    const e = Number(r.player.playSeconds) || 0;
    (r.player.abyssT0 || (r.player.abyssT0 = e), (r.player.abyssFloorAt = e));
  } else r.abyssRun = null;
  ((r.player.x = a),
    (r.player.y = t),
    (r.player.hp = V()),
    (r.player.resource = P().resource),
    (r.player.targetId = null),
    A(null),
    (r.player.invulnerable = 3),
    (r.player.poison = 0),
    (r.player.poisonTimer = 0),
    (r.player.slowTimer = 0),
    (r.player.slowFactor = 1),
    (r.player.stunTimer = 0),
    (r.player.blindTimer = 0),
    (r.player.blindMissChance = 0),
    (r.player.lastKiller = null),
    (r.player.attackGate = 0),
    (r.threat = Ks(l.threat)),
    (r.entities = ur(l)),
    l.id.startsWith(Se) && L(l.id).completed && (r.entities = r.entities.filter((e) => e.friendly || e.npc)),
    o && Re(r.entities, c));
  const p = Ie(l.id, L(l.id), o);
  if (Number.isFinite(p)) {
    const e = r.entities.filter((e) => e.boss || e.friendly || e.npc),
      a = r.entities.filter((e) => !e.boss && !e.friendly && !e.npc);
    r.entities = e.concat(a.slice(-p));
  }
  ((r.drops = []),
    o ||
      (function (e) {
        if (!e || 7 !== e.stageNumber) return !1;
        if (yr() >= mr) return !1;
        if (
          (function () {
            const e = Object.values(r.player?.equipment || {}).some((e) => String(e?.id || "").startsWith("stage7-guarantee-")),
              a = (r.inventory || []).some((e) => String(e?.id || "").startsWith("stage7-guarantee-")),
              t = (r.drops || []).some((e) => String(e?.id || "").startsWith("stage7-guarantee-"));
            return e || a || t;
          })()
        )
          return !1;
        const a = (e.drops || []).find((e) => "weapon" === e.slot);
        if (!a) return !1;
        const t = e.townRect,
          s = { ...a, id: `stage7-guarantee-${e.id}-${Date.now()}`, x: t.x + t.w / 2 + 48, y: t.y + t.h / 2, source: "第7关军需保底" },
          n = Q(r.difficulty, ee(r.mapProgress), r.abyssBest || 0),
          o = sa({ level: Math.max(1, e.levelMin || 1), random: Math.random, extraPool: "ashen" === n.id ? te : [] });
        (o.length && (s.affixes = o),
          r.drops.push(s),
          St(`<b>第7关武器保底</b>：武器战力低于 ${mr}，营地已放置 <b style="color:${s.color}">${s.name}</b>，按 F 拾取。`, "loot"),
          Tt("第7关武器保底：营地已放置一把本图武器"),
          i("map", "stage7WeaponGuarantee", { item: s.name, power: S(s), weaponPower: yr(), x: Math.round(s.x), y: Math.round(s.y) }));
      })(l),
    (r.particles = []),
    (r.texts = []),
    (r.hazards = []),
    (r.hazardsSpawned = 0),
    o || (r.hazardStats = { detonated: 0, hit: 0 }),
    o || (r.diagnostics = ie()),
    (r.healZones = []),
    (r.shopOpen = !1),
    (r.hoveredEntityId = null),
    (Oe.combo = 0),
    (Oe.comboTimer = 0),
    (Oe.shake = 0),
    (Oe.levelUp = 0),
    (Oe.fireballs = []),
    (Oe.skillFx = []),
    (r.quest = L(e)));
  const d = Fe(r.difficulty, ee(r.mapProgress), r.abyssBest || 0, l.stageNumber || 0, r.classId, l.abyssFloor || 0);
  ((r.chaseRate = d.chase), (r.incomingMult = d.dmg), (r.potionCap = d.cap));
  const u = l.id.startsWith(Se) && !o && !r.player.visitedMaps[e];
  if (
    (7 === l.stageNumber &&
      !o &&
      !r.player.visitedMaps[e] &&
      (function (e) {
        !e ||
          7 !== e.stageNumber ||
          ((r.player.potion = (r.player.potion || 0) + hr),
          St(`<b>第7关军需补给</b>：生命药水 +${hr}（当前 ${r.player.potion} 瓶）。`, "loot"),
          Tt(`第7关军需补给：生命药水 +${hr}`),
          i("map", "stage7EntryPotions", { gain: hr, total: r.player.potion }));
      })(l),
    (r.player.visitedMaps[e] = !0),
    u)
  ) {
    const a = He(e, l.abyssFloor);
    a > 0 && ((r.player.potion += a), St(`深层补给：生命药水 +${a}（每层首次发放，死亡保留）。`, "loot"));
  }
  if (d.cap >= 0 && (r.player.potion || 0) > d.cap) {
    const e = (l.abyssFloor || 0) > 0,
      a = `${r.player.potion} → ${d.cap}`;
    (St(
      e
        ? `<b>深层药水预算</b>：本层入场最多携带 ${d.cap} 瓶生命药水（${a}）。`
        : `<b>灰烬 · 后段补给限制</b>：本关入场最多携带 ${d.cap} 瓶生命药水（${a}）。`,
      "loot"
    ),
      e ? (cr = d.cap) : s || Tt(`灰烬后段：本关入场限带 ${d.cap} 瓶药水（第 51 关起每瓶回复减半）`),
      (r.player.potion = d.cap));
  }
  if (!s) {
    (St(`进入 <b>${l.name}</b>：推荐 Lv.${l.levelMin}-${l.levelMax}，${l.dangerLabel}。`, "loot"),
      St(`<b>${l.story.chapterTitle} · ${l.story.beatTitle}</b>：${l.story.summary}`, "loot"),
      l.threat && St(`地图威胁 <b>${l.threat.label}</b>：${l.threat.desc}。`, "warn"),
      St(`${l.story.speaker}：${l.story.dialogue}`),
      Tt(`${l.name} · ${l.subtitle}（Lv.${l.levelMin}-${l.levelMax}）`),
      ("danger" !== l.danger && "desolate" !== l.danger) ||
        St('本区为<b style="color:#ee9b91">危险区</b>：实际游戏会按规则结算 PK 爆装。', "warn"));
    const a = L(e);
    a.completed || St(`目标：击败 <b>${a.need} 只小怪</b>并击破<b>${U[e].boss}</b>。`, "loot");
  }
  const m = r.entities.find((e) => e.boss);
  (i("map", "loadReady", {
    mapId: e,
    entities: r.entities.length,
    monsters: r.entities.filter((e) => !e.boss && !e.friendly).length,
    bossHp: m ? Math.round(m.hp) : null,
    bossMaxHp: m ? Math.round(m.maxHp) : null,
    playerHp: Math.round(r.player.hp),
    playerMaxHp: V()
  }),
    import("./chunks/asset-packs-ArwWAo8v.js").then((e) => e.prefetchNextChapter(l.chapter)).catch(() => {}));
}
let gr = null,
  vr = !0;
function br() {
  if ("undefined" == typeof document) return;
  const e = document.body;
  function a() {
    setTimeout(() => e.classList.remove("class-revealing"), 800);
  }
  (e.classList.remove("class-pending"),
    e.classList.add("class-revealing"),
    (vr = !1),
    setTimeout(() => {
      (wt(), Ht(), (vr = !0));
    }, 16),
    Kn > 0 ? a() : window.addEventListener("oneknife:first-frame", a, { once: !0 }));
}
function kr(e, a) {
  99 === a && Tt(e);
}
async function xr(e) {
  (i("boot", "chooseClass", { classId: e, name: c[e]?.name || null }),
    "undefined" != typeof performance && performance.mark && performance.mark("boot:choose-start"),
    xt().catch(() => {}),
    Qn(),
    await De(e),
    await er(),
    "undefined" != typeof performance && performance.mark && performance.mark("boot:combat-ready"),
    Ae(Ce(e)),
    "undefined" != typeof performance && performance.mark && performance.mark("boot:state-ready"),
    (r.player.guideStep = 1),
    fr("ash_outskirts", 480, 780, !0),
    "undefined" != typeof performance && performance.mark && performance.mark("boot:map-ready"),
    y("classModal").classList.add("hidden"),
    br(),
    Qt(),
    "undefined" != typeof performance && performance.mark && performance.mark("boot:persist-end"),
    St(`你选择了 <b>${c[e].name}</b>，矿道深处传来石碑碎裂声。`),
    St("百图征途开启：每关都要完成<b>普通怪清剿</b>并击破<b>区域首领</b>。", "loot"),
    St("前 10 关每图提升一级，后期逐步变为每 2、3、4 图提升一级。", "loot"),
    St("出城后会自动记录目标，点击怪物即可锁定"),
    kr("新手引导 1/3：用 WASD / 摇杆移动，走出营地一段距离", 1),
    "undefined" != typeof performance && performance.mark && performance.mark("boot:choose-rendered"),
    "undefined" != typeof performance && performance.mark && performance.mark("boot:render-end"),
    (function (e = 2500) {
      k() ||
        gr ||
        (gr = setTimeout(() => {
          ((gr = null),
            k() ||
              ("undefined" != typeof performance && performance.mark && performance.mark("maps_init_start"),
              x()
                .then(() => {
                  ("undefined" != typeof performance && performance.mark && performance.mark("maps_init_end"),
                    i("boot", "mapsReady", X()),
                    Ht());
                })
                .catch((e) => {
                  n("boot", "mapsLoadFailed", { message: String(e?.message || e) });
                })));
        }, e));
    })());
}
function Mr() {
  if (r.player.targetId) {
    const e = r.entities.find((e) => e.id === r.player.targetId && e.alive);
    if (e && !e.friendly && !e.npc && C(r.player, e) < 330) return e;
  }
  return (
    r.entities.filter((e) => e.alive && !e.npc && !e.friendly && C(r.player, e) < 310).sort((e, a) => C(r.player, e) - C(r.player, a))[0] ||
    null
  );
}
function wr(e) {
  if (e?.friendly) s("input", "selectIgnored", { reason: "friendly", id: e.id });
  else {
    if (e?.npc && r.player.level < ye.minLevelToAttack)
      return (
        s("input", "selectIgnored", { reason: "pkProtect", id: e.id, level: r.player.level }),
        void Tt(`Lv.${ye.minLevelToAttack} 前不能主动攻击其他玩家（PK 保护）`)
      );
    if (((r.player.targetId = e ? e.id : null), A(null), e)) {
      s("input", "selectTarget", { id: e.id, name: e.name, boss: Boolean(e.boss), dist: Math.round(C(r.player, e)), hp: Math.round(e.hp) });
      const a = e.elite?.title ? `${e.elite.title}·${e.name}` : e.name;
      (St(`锁定目标：<b>${a}</b>${e.boss ? ` · 阶段 ${e.phase}/${K().boss.phases}` : ""}`),
        Tt(`${a} 已锁定，按 ${Sa("attack")} 或点击普攻攻击`));
    } else s("input", "clearTarget");
    mt ? pt.renderTarget() : (vt.renderTarget = !0);
  }
}
function $r(e, a, t, s, n = null) {
  const o = P();
  e.npc && (e.hostile = !0);
  const l = Ys(r.threat, Ke() || Ye() || Xe());
  if (
    (l < 1 && v("threat-dust", 5e3, "debug", "threat", "dustDamage", { mult: l }),
    Ts({ blindTimer: r.player.blindTimer, missChance: r.player.blindMissChance }))
  )
    return (pe.hit(), Et("未命中", e.x, It(e, 6), "#8b98a5", 12), t && St(`${t} 落空：<b>${e.name}</b> 隐于雾中。`), 0);
  const {
      damage: i,
      critical: c,
      chargeGain: p
    } = ia({
      target: e,
      hero: o,
      player: r.player,
      multiplier: a * l * sr("damageMult") * ("普通" === s || "火球" === s || "道符" === s ? 1 : sr("skillDamageMult")),
      kind: s,
      fastForward: ta,
      setAttack: ca().attack
    }),
    d = e.rangeWard ? C(r.player, e) : 0,
    u = pa(i, d, e.rangeWard);
  (u !== i && v("range-ward", 4e3, "debug", "combat", "rangeWard", { gap: Math.round(d), from: i, to: u }),
    e.npc && (e.hostile = !0),
    pe.hit());
  const m = e.hp,
    h = m / Math.max(1, e.maxHp),
    y = Ss({
      passives: e.abilities?.passives,
      damage: u,
      ctx: { hpRatio: h, firstHit: !e.tookFirstHit, melee: "普通" === s || "破甲" === s }
    });
  let f = y.damage;
  if (e.elite && f > 0) {
    const a = Math.hypot(e.x - (e.spawnX ?? e.x), e.y - (e.spawnY ?? e.y)),
      t = Os(e, a);
    t < 1 &&
      ((f = Math.max(1, Math.round(f * t))),
      e.hoardShown || ((e.hoardShown = !0), Et("守财：离开地盘后减伤", e.x, It(e, 30), "#e7c66b", 10)));
  }
  if (e.boss && f > 0) {
    const a = r.entities.find((a) => a.alive && !a.friendly && !a.boss && Gs(a, "guardian") && C(a, e) <= Ds);
    if (a) {
      const e = Math.min(f, Math.max(1, Math.round(f * zs)));
      ((a.hp = Math.max(0, a.hp - e)), (a.hitFlash = 0.12), (f -= e), Et(`护卫 -${e}`, a.x, It(a, 20), "#78b6ec", 11), a.hp <= 0 && Cr(a));
    }
  }
  if ((e.shieldValue || 0) > 0) {
    const a = Math.min(e.shieldValue, f);
    ((e.shieldValue -= a), (f -= a), a > 0 && Et(`盾 -${a}`, e.x, It(e, 26), "#78b6ec", 11));
  }
  y.consumed.includes("firstHitReduce") ? (e.tookFirstHit = !0) : void 0 === e.tookFirstHit && (e.tookFirstHit = !1);
  const g = Rs({ passives: e.abilities?.passives, hp: m, maxHp: e.maxHp, damage: f, usedLethalSave: e.usedLethalSave });
  (g.saved && ((e.usedLethalSave = !0), Et("残军意志", e.x, It(e, 20), "#e7b36b", 12)),
    (e.hp = Math.max(0, g.hp)),
    (e.hitFlash = 0.12),
    !(f > 0 && e.alive) || e.friendly || e.npc || e.boss || e.aggro || (e.aggro = !0),
    (r.player.charge = ke(r.player.charge + p, 0, 100)));
  const b = "普通" === s || "破甲" === s || "冲锋" === s ? Es(e.abilities?.passives, f, { invulnerable: r.player.invulnerable }) : 0;
  return (
    b > 0 &&
      ((r.player.hp = Math.max(0, r.player.hp - b)),
      pr("反伤", b, "reflect"),
      r.player.hp <= 0 && (r.player.lastKiller = `${e.name}·反伤`),
      Et(`-${b}`, r.player.x, Ft(6), "#f16d66", 11)),
    c && ((Oe.shake = 0.22), (Oe.shakePower = 5)),
    Rt(e.x, e.y, o.color, "范围" === s ? 14 : 7),
    n && Oe.skillFx.push({ key: n, x: e.x, y: e.y - 12, life: 0.28, total: 0.28 }),
    Et(`${f}`, e.x, It(e, 6), "爆发" === s ? "#e7b36b" : "#eff4ef", "爆发" === s ? 18 : 13),
    t && St(`${t} 命中 <b>${e.name}</b>，造成 ${f} 点伤害。`),
    e.hp <= 0 && Cr(e),
    f
  );
}
function Lr(e, a = 1) {
  return r.entities
    .filter((a) => a.alive && !a.friendly && (!a.npc || r.player.level >= ye.minLevelToAttack) && C(r.player, a) <= e)
    .sort((e, a) => C(r.player, e) - C(r.player, a))
    .slice(0, a);
}
function Tr() {
  if (f.paused) return;
  if (!r) return;
  const e = P();
  if (r.player.attackTimer > 0) return;
  const a = Mr();
  if (!a) {
    r.player.autoAttackId = null;
    const a = r.entities.filter((e) => e.alive && !e.friendly && !e.npc).sort((e, a) => C(r.player, e) - C(r.player, a))[0];
    if (a) {
      const t = Math.round(C(r.player, a));
      Tt(`附近没有可攻击目标：最近的 ${a.name} 距离 ${t}（射程 ${e.range}），先靠近`);
    } else Tt("附近没有可攻击目标：往东侧主路走，或按 Space 搜索");
    return;
  }
  if (C(r.player, a) > e.range) return ((r.player.targetId = a.id), (r.player.autoAttackId = a.id), void A({ x: a.x, y: a.y }));
  r.player.autoAttackId = null;
  const t = "mage" === r.classId ? xn : 0;
  ((r.player.attackTimer = e.cooldown * sr("cooldownMult")),
    (r.player.resource = ke(r.player.resource + ("warrior" === r.classId ? 6 : "taoist" === r.classId ? 4 : Mn - t), 0, e.resource)),
    "mage" !== r.classId ? $r(a, 1, "普攻", "taoist" === r.classId ? "道符" : "普通") : Sr(a));
}
function Sr(e, a = {}) {
  Oe.fireballs.push({
    x: r.player.x,
    y: r.player.y - 18,
    target: e,
    mult: a.mult || 1,
    name: a.name || "火球",
    kind: a.kind || "火球",
    fxKey: a.fxKey,
    size: a.size || 34
  });
}
function Er(e) {
  if (f.paused) return;
  if (!r) return;
  const a = P(),
    t = a.skills[e];
  if (t) {
    if (!(
      r.player.cooldowns[e] > 0 ||
      (r.player.skillLock || 0) > 0 ||
      (r.player.castWindup || 0) > 0 ||
      (r.player.recovery || 0) > 0 ||
      r.player.resource < t.cost
    )) {
      if (Da) {
        const a = Ra(t),
          s = "治疗" !== t.kind && "召唤" !== t.kind,
          n = s ? Mr() : null;
        return s && !n
          ? void Tt("先锁定一个目标")
          : ((r.player.castWindup = a.windup),
            (r.player.castTimer = a.windup),
            (r.player.pendingSkill = e),
            void i("skill", "castStart", { skill: t.name, windup: a.windup }));
      }
      Rr(e);
    }
  } else e < (Number(a.slotCount) || a.skills.length) && Tt(`第 ${e + 1} 槽尚未开放`);
}
function Rr(e) {
  const a = P(),
    s = a.skills[e];
  if (!s) return void t("skill", "castMissing", { index: e, classId: r.classId });
  if (r.player.cooldowns[e] > 0) return;
  if ((r.player.skillLock || 0) > 0) return void Tt(`技能被封锁（剩余 ${r.player.skillLock.toFixed(1)} 秒）`);
  if (r.player.resource < s.cost) return void Tt(`${a.resourceName}不足，击杀怪物或使用药水恢复`);
  const n = Mr();
  if ("治疗" === s.kind)
    return (
      i("skill", "cast", { skill: s.name, kind: s.kind, hp: Math.round(r.player.hp), maxHp: V() }),
      (r.player.resource -= s.cost),
      (r.player.cooldowns[e] = s.cd),
      (r.player.lastSkillAge = 0),
      (r.healZones = [
        { x: r.player.x, y: r.player.y, radius: s.area || Ue.healZone.radius, life: Ue.healZone.duration, tick: Ue.healZone.tick }
      ]),
      (r.player.charge = ke(r.player.charge + 18, 0, 100)),
      Oe.skillFx.push({ key: Ha[s.name], x: r.player.x, y: r.player.y - 20, life: 0.4, total: 0.4 }),
      St(`生息法阵：${Ue.healZone.duration} 秒内每秒回 ${Math.round(100 * Ue.healZone.perSecond)}% 生命，离开失效。`, "loot"),
      void Tt("生息法阵展开：留在阵中持续回复，离开失效")
    );
  if ("召唤" === s.kind) {
    ((r.player.resource -= s.cost), (r.player.cooldowns[e] = s.cd), (r.player.lastSkillAge = 0), (r.player.castTimer = 0.35));
    const t = "twin" === r.player.runes?.summon ? "twin" : "single",
      n = Aa({ player: r.player, hero: a, level: r.player.level, id: `bone-guard-${Date.now()}`, rune: t });
    return (
      r.entities.push(...n),
      (r.player.charge = ke(r.player.charge + 12, 0, 100)),
      n.forEach((e) => Oe.skillFx.push({ key: Ha[s.name], x: e.x, y: e.y - 14, life: 0.4, total: 0.4 })),
      St(`骨卫在场景中现身：${n.length} 只，${n[0].summonLife} 秒内自动索敌。`, "loot"),
      Tt(`骨卫×${n.length} 已现身：${n[0].summonLife} 秒内自动索敌`),
      void Ht()
    );
  }
  if (!n) return void Tt("先锁定一个目标");
  if (C(r.player, n) > s.range) return (A({ x: n.x, y: n.y }), void Tt(`正在进入 ${s.name} 的施法距离`));
  (i("skill", "cast", {
    skill: s.name,
    kind: s.kind,
    target: n.id,
    targetName: n.name,
    dist: Math.round(C(r.player, n)),
    resource: Math.round(r.player.resource - s.cost)
  }),
    (r.player.resource -= s.cost),
    (r.player.cooldowns[e] = s.cd),
    (r.player.lastSkillAge = 0),
    (r.player.castTimer = 0.35));
  const o = s.damage * (1 + p.multiplierPerLevel * (r.player.skillLevels?.[e] || 0));
  if ("冲锋" === s.kind) {
    const e = Ca({ from: r.player, to: n, stopGap: (n.radius || 0) + 16 }),
      a = K();
    if (
      ((r.player.x = ke(e.x, 55, a.width - 55)),
      (r.player.y = ke(e.y, 55, a.height - 55)),
      (r.player.invulnerable = Math.max(r.player.invulnerable, Ue.charge.invulnerable)),
      $r(n, o, s.name, s.kind, Ha[s.name]),
      n.alive)
    ) {
      const e = Pa({ origin: r.player, target: n, bounds: { minX: 55, maxX: a.width - 55, minY: 55, maxY: a.height - 55 } });
      ((n.x = e.x), (n.y = e.y));
    }
    return (
      St(`震地冲：突进 ${Math.round(e.travel)}px 并击退，${Ue.charge.invulnerable.toFixed(1)} 秒无敌。`, "loot"),
      void Tt(`震地冲：突进 ${Math.round(e.travel)}px，击退目标`)
    );
  }
  if ("炎弹" === s.kind)
    return (
      Sr(n, { mult: o, name: s.name, kind: s.kind, fxKey: Ha[s.name], size: 44 }),
      void St(`<b>${s.name}</b> 射出，命中后附加 3 秒灼烧。`, "loot")
    );
  if ("破甲" !== s.kind) {
    if ("穿透" === s.kind) {
      const e = Na({ origin: r.player, aim: n, entities: r.entities, range: s.range, maxTargets: Ue.pierce.maxTargets }),
        a = e.length ? e : [n];
      return (
        a.forEach((e) => $r(e, o, null, s.kind, Ha[s.name])),
        (Oe.pierce = { x1: r.player.x, y1: r.player.y, x2: n.x, y2: n.y, life: 0.18 }),
        St(`<b>${s.name}</b> 穿透 ${a.length} 个目标（上限 ${Ue.pierce.maxTargets}）。`, "loot"),
        void (a.length > 1 && Tt(`${s.name} 穿透 ${a.length} 个目标`))
      );
    }
    if (s.paralyze) {
      const e = Lr(s.range, 5),
        a = [];
      if (
        (e.forEach((e) => {
          if (($r(e, o, s.name, s.kind, Ha[s.name]), !e.alive || e.friendly || e.npc)) return;
          const t = (function (e) {
            return (
              Ua.tierDurations[
                (function (e) {
                  return e?.boss ? Wa.boss : ((a = e?.controlTier), (Va.has(a) ? a : null) || (e?.elite ? Wa.elite : Wa.normal));
                  var a;
                })(e)
              ] ?? Ua.defaultDuration
            );
          })(e);
          (Ka(e, t, s.name), a.push({ id: e.id, name: e.name, controlTier: e.controlTier || null, seconds: t }));
        }),
        Oe.skillFx.push({ key: Ha[s.name], x: r.player.x, y: r.player.y - 20, life: 0.4, total: 0.4 }),
        i("skill", "thunderPrison", { hit: e.length, paralyzed: a, resource: Math.round(r.player.resource) }),
        a.length)
      ) {
        const t = a.map((e) => `${e.name} ${e.seconds}s`).join("、");
        (St(`<b>${s.name}</b> 命中 ${e.length} 个目标，麻痹：${t}。`, "loot"), Tt(`${s.name}：${a.length} 个目标被麻痹`));
      } else (St(`<b>${s.name}</b> 命中 ${e.length} 个目标。`, "loot"), Tt(`${s.name}：命中 ${e.length} 个目标`));
      return;
    }
    "范围" === s.kind ? Lr(s.range, 5).forEach((e) => $r(e, o, s.name, s.kind, Ha[s.name])) : $r(n, o, s.name, s.kind, Ha[s.name]);
  } else if (($r(n, o, s.name, s.kind, Ha[s.name]), n.alive)) {
    const e = Ba(n);
    (St(`破甲：<b>${n.name}</b> ${e} 层，${Ue.armorBreak.duration} 秒。`, "loot"), Tt(`破甲 ${e} 层`));
  }
}
function Ir() {
  if (f.paused) return;
  if (!r || r.player.charge < 100) return void Tt("破势槽未满，先用职业行为积累一刀时刻");
  const e = Mr();
  if (!e || C(r.player, e) > 330) return void Tt("锁定一个目标再释放一刀时刻");
  (i("skill", "oneMoment", { target: e.id, name: e.name, classId: r.classId }),
    (r.player.charge = 0),
    Oe.skillFx.push({ key: za, x: e.x, y: e.y - 14, life: 0.45, total: 0.45 }));
  const a = !r.player.oneMomentUsed;
  r.player.oneMomentUsed = !0;
  const t = $r(e, "warrior" === r.classId ? 3.2 : "mage" === r.classId ? 2.7 : 2.35, "一刀时刻", "爆发");
  (a
    ? (Et("999", e.x, It(e, 34), "#e7b36b", 25), St("<b>一刀时刻</b>首次触发：剧情飘字显示 999，实际结算仍为服务器伤害。", "loot"))
    : St(`一刀时刻完成真实结算：${t} 点伤害。`, "loot"),
    Tt("一刀时刻：下一次核心爆发已命中"));
}
function Fr() {
  const e = ee(r.mapProgress);
  return Math.min(41, la(e).level + 1);
}
let Hr = 0;
const Ar = 110;
function Cr(e) {
  if (!e || e.friendly) return;
  const a = Ps(e.abilities?.onDeath, { entity: e });
  if (a.revive && !e.revivedOnce)
    return (
      (e.revivedOnce = !0),
      (e.hp = Math.max(1, Math.round(e.maxHp * a.revive.hpRatio))),
      (e.hitFlash = 0.2),
      Et("残星复起", e.x, It(e, 20), "#a88ce3", 13),
      void St(`<b>${e.name}</b> 残星复起：从濒死中短暂复原。`, "warn")
    );
  if (
    (a.hazard &&
      (r.hazards.push(a.hazard), (r.hazardsSpawned = (r.hazardsSpawned || 0) + 1), Et("孢子爆裂", e.x, It(e, 20), "#8fc7a2", 12)),
    (e.alive = !1),
    e.boss && (r.player.victoryTimer = 3),
    (e.respawn = e.boss ? 42 : e.npc ? 90 : he(28, 45)),
    (e.hp = e.maxHp),
    (function (e) {
      if (
        e?.elite &&
        (Gs(e, "toxic") &&
          (r.hazards.push({
            x: e.x,
            y: e.y,
            r: 80,
            damage: Math.max(6, Math.round(0.35 * e.attack)),
            life: 1.2,
            telegraph: 1.2,
            snap: !1,
            fade: 0.5,
            attackerLevel: e.level
          }),
          (r.hazardsSpawned = (r.hazardsSpawned || 0) + 1),
          Et("毒爆", e.x, It(e, 20), "#8fc7a2", 12)),
        Gs(e, "split") && !e.splitling)
      ) {
        const a = K();
        for (let t = 0; t < qs.count; t += 1) {
          const s = (2 * Math.PI * t) / qs.count + he(-0.3, 0.3),
            n = Math.max(1, Math.round(e.maxHp * qs.hpRatio));
          r.entities.push({
            id: `${e.id}-split-${t}`,
            name: e.name,
            level: e.level,
            color: e.color,
            hp: n,
            maxHp: n,
            attack: Math.max(1, Math.round(e.attack * qs.attackRatio)),
            defense: e.defense,
            exp: Math.round(0.4 * (e.exp || 0)),
            gold: Math.round(0.4 * (e.gold || 0)),
            radius: Math.max(10, Math.round(0.75 * e.radius)),
            x: ke(e.x + 46 * Math.cos(s), 55, a.width - 55),
            y: ke(e.y + 46 * Math.sin(s), 55, a.height - 55),
            alive: !0,
            friendly: !1,
            splitling: !0,
            elite: null,
            controlTier: "normal",
            hitFlash: 0,
            wander: 6 * Math.random(),
            poisonTimer: 0,
            morph: 0,
            spawnX: e.x,
            spawnY: e.y,
            patrolRadius: 40,
            aggro: !0,
            abilities: { ...e.abilities, onDeath: null },
            usedLethalSave: !1,
            shieldValue: 0,
            rageStacks: 0,
            attackCooldown: he(0.8, 1.6),
            windup: 0,
            windupTotal: qe.normal.windup,
            armorBreakTimer: 0
          });
        }
        Et("分裂", e.x, It(e, 28), "#e7b36b", 12);
      }
    })(e),
    e.npc)
  ) {
    r.player.sin = (r.player.sin || 0) + ye.sinPerKill;
    const e = r.player.sin >= ye.redNameThreshold;
    return (
      St(`<b>罪恶 +${ye.sinPerKill}</b>：击杀白名，当前 ${r.player.sin}${e ? "，红名" : ""}。`, "warn"),
      pe.redName(),
      e && Tt("你已红名：死亡将掉落穿戴装备"),
      (r.player.targetId = null),
      void A(null)
    );
  }
  e.boss ? pe.bossKill() : pe.kill();
  const s = Boolean(e.boss && fe(K().echoVictoryRule, r.quest.kills, r.quest.need));
  e.boss && (r.quest.echoEarlyDefeated = s);
  const n = P(),
    o = ge({ target: e, quest: r.quest, rule: U[r.currentMapId] });
  r.bestiary = ve(r.bestiary || {}, e.name);
  const l = Q(r.difficulty, ee(r.mapProgress), r.abyssBest || 0),
    c = r.abyssFloor > 0 ? be(r.abyssFloor).exp : 1,
    d = Math.round(o.expGain * (e.elite ? Ns.expMult : 1) * (1 + l.expB) * c * sr("expMult")),
    u = sr("goldMult"),
    m = Math.round((e.gold || 0) * u);
  (!(function (e) {
    const a = je({ level: r.player.level, exp: r.player.exp, nextExp: r.player.nextExp, expGain: e, levelCap: Fr() });
    ((r.player.level = a.level),
      (r.player.exp = a.exp),
      (r.player.nextExp = a.nextExp),
      a.levelsGained &&
        ((r.player.skillPoints = (r.player.skillPoints || 0) + p.pointsPerLevel * a.levelsGained),
        (r.player.hp = V()),
        (r.player.resource = P().resource),
        pe.levelup(),
        (Oe.levelUp = 1.1),
        (Oe.shake = 0.2),
        (Oe.shakePower = 4),
        Rt(r.player.x, r.player.y, "#e7b36b", 26),
        Et("LEVEL UP", r.player.x, Ft(26), "#e7b36b", 20),
        St(
          `<b>等级提升</b>：Lv.${r.player.level}，技能点 +${p.pointsPerLevel * a.levelsGained}（点右上「技能」升级），上限 Lv.${Fr()}。`,
          "loot"
        ),
        Tt(`升级：Lv.${r.player.level}，技能点 +${a.levelsGained}（点右上「技能」升级）`)));
  })(d),
    (r.player.gold += m),
    (r.player.totalKills += 1),
    (r.player.kills += 1),
    e.boss || (r.quest.kills = Math.min(r.quest.need, r.quest.kills + 1)),
    (r.player.resource = ke(r.player.resource + n.resource * o.resourceGainRatio, 0, n.resource)),
    (r.player.charge = ke(r.player.charge + o.chargeGain, 0, 100)),
    (function (e) {
      const a = r.player?.equipment || {},
        t = _e(a);
      if (t > 0 && (r.player.hp || 0) > 0) {
        const e = V(),
          a = r.player.hp;
        r.player.hp = Math.min(e, a + t);
        const s = Math.round(r.player.hp - a);
        s > 0 && Et(`+${s}`, r.player.x, Ft(18), "#8fe0a6", 12);
      }
      const s = Ge(a);
      if (s <= 0 || Hr >= 1) return;
      const n = r.entities.filter((a) => a && a !== e && a.alive && !a.friendly && !a.npc && Math.hypot(a.x - e.x, a.y - e.y) <= Ar);
      if (n.length) {
        Hr += 1;
        try {
          for (const e of n)
            ((e.hp = Math.max(0, e.hp - s)), (e.hitFlash = 0.12), Et(`-${s}`, e.x, It(e, 14), "#f0a26b", 12), e.hp <= 0 && Cr(e));
          Et("爆裂", e.x, It(e, 34), "#f0a26b", 12);
        } finally {
          Hr -= 1;
        }
      }
    })(e));
  const h = xe({ count: Oe.combo });
  if (
    ((Oe.combo = h.count),
    (Oe.comboTimer = h.timer),
    h.count >= 2 && Et(`${h.count} 连击`, r.player.x, Ft(32), "#e7b36b", 13 + Math.min(7, h.count)),
    h.milestone)
  ) {
    const e = Math.round(h.bonusGold * u);
    ((r.player.gold += e), St(`<b>${h.count} 连击</b>：额外 ${e} 金币（每 ${Me.bonusEvery} 连击一次）。`, "loot"));
  }
  if (e.boss)
    if (
      ((Oe.shake = 0.32),
      (Oe.shakePower = 7),
      (r.player.marks += o.marksGain),
      o.marksGain > 0 && St(`<b>首领击破</b>：${e.name} 倒下，印记 +${o.marksGain}。`, "loot"),
      s)
    )
      ((r.quest.bossDefeated = !1),
        (r.quest.bossMarksAwarded = !1),
        (r.quest.completionAnnounced = !1),
        St(`<b>回响提前击破</b>：${e.name} 42 秒后重生；先清 5 只小怪再击破才算通关。`, "warn"),
        Tt("回响提前击破：先清完普通怪，回响会重生再战"));
    else {
      ((r.quest.bossDefeated = !0),
        "clear-first" === K().echoVictoryRule && (r.quest.bossMarksAwarded = !0),
        Tt("首领结算完成：贡献快照已锁定"));
      const a = r.entities.filter((a) => a.alive && !a.boss && !a.friendly && !a.npc && Math.hypot(a.x - e.x, a.y - e.y) < 260);
      for (const e of a) ((e.alive = !1), (e.hp = e.maxHp), (e.respawn = Math.max(e.respawn || 0, 42)));
      a.length && St(`首领余波清空附近 ${a.length} 只小怪。`, "loot");
    }
  else
    (St(`${e.name} 被击败，获得 ${d} 经验与 ${m} 金币。`),
      Nr(3),
      ("danger" === K().danger || "desolate" === K().danger) &&
        r.player.sin > 0 &&
        (r.player.sin = Math.max(0, r.player.sin - ye.sinDecayPerDangerKill)));
  Rt(e.x, e.y, e.boss ? "#e7b36b" : "#d8e8dc", e.boss ? 30 : 16);
  const y = 3 === r.player.guideStep && (r.player.guideKillDrop || 0) < 1;
  y && (r.player.guideKillDrop = (r.player.guideKillDrop || 0) + 1);
  const f = we({ source: e, difficultyId: l.id, guideFirstKill: y });
  i("combat", "kill", {
    target: e.id,
    name: e.name,
    boss: Boolean(e.boss),
    exp: d,
    gold: m,
    marks: o.marksGain,
    difficulty: l.id || r.difficulty || "normal",
    level: r.player.level,
    drops: f
  });
  for (let a = 0; a < f; a += 1) Br(e, a);
  (Pr() &&
    (function (e) {
      const a = Qt();
      (i("save", "autosave", { mapName: e, ok: a, map: r.currentMapId }),
        a
          ? (St(`<b>${e}通关进度已自动保存</b>：刷新或任务中断后会从当前地图恢复。`, "loot"), Tt(`${e}已通关并自动保存`))
          : t("save", "autosaveFailed", { mapName: e }));
    })(K().name),
    (r.player.targetId = null),
    A(null));
}
function Pr() {
  const e = K(),
    a = U[e.id],
    t = L();
  if (a?.abyss) {
    if (
      (t.kills >= t.need &&
        !t.killAnnounced &&
        ((t.killAnnounced = !0),
        t.bossDefeated ||
          ((function () {
            let e = 0;
            for (const a of r.entities)
              a.boss || a.friendly || a.npc || a.summoned || ((a.alive = !1), (a.hp = a.maxHp), (a.respawn = 1 / 0), (e += 1));
            e > 0 && St(`清剿完成：${e} 只残余杂兵退散，首领战开始。`, "loot");
          })(),
          St(`本层清剿完成：点目标卡或按 T 深入下一层，或挑战守门者${a.boss}。`, "loot"))),
      (t.completed = t.kills >= t.need && t.bossDefeated),
      t.completed && !t.completionAnnounced)
    ) {
      t.completionAnnounced = !0;
      const e = Math.max(0, Number(r.abyssFloor) || 0);
      St(`<b>深层第 ${e} 层清层</b>：本层已锁定，怪物不再重生；点目标卡或按 T 深入下一层。`, "loot");
      const a = Number(r.player.playSeconds) || 0,
        s = r.player;
      return (
        (s.abyssSec = (Number(s.abyssSec) || 0) + Math.max(0, a - (Number(s.abyssFloorAt) || a))),
        (s.abyssFloorAt = a),
        (s.abyssFloors = (Number(s.abyssFloors) || 0) + 1),
        (s.abyssFloors || 0) >= 5 &&
          import("./chunks/abyss-pace-BQhh_H1y.js")
            .then((e) => {
              const a = e.recordAbyssPace(s);
              a?.prev && e.notifyPaceRecord(a, St);
            })
            .catch(console.error),
        e > 0 &&
          e % 10 == 0 &&
          import("./chunks/abyss-pace-BQhh_H1y.js")
            .then((t) =>
              t.announceAbyssMilestone({
                player: s,
                floor: e,
                ps: a,
                best: r.abyssBest || e,
                deaths: r.diagnostics?.deaths,
                log: St,
                toast: Tt
              })
            )
            .catch(console.error),
        Qr(),
        !0
      );
    }
    return !1;
  }
  if (
    (t.kills >= t.need &&
      !t.killAnnounced &&
      ((t.killAnnounced = !0),
      t.bossDefeated || (St(`清剿完成：下一步击败区域首领 <b>${a.boss}</b>。`, "loot"), Tt(`清剿完成，下一步：击败 ${a.boss}`))),
    (t.completed = t.kills >= t.need && t.bossDefeated),
    !t.completed || t.completionAnnounced)
  )
    return !1;
  ((t.completionAnnounced = !0), t.rewardClaimed || ((t.rewardClaimed = !0), (r.player.gold += $e.gold), (r.player.marks += $e.marks)));
  const s = Le(r.difficulty, ee(r.mapProgress), r.abyssBest || 0);
  if (s.gold > 0 || s.drops > 0) {
    r.player.gold += s.gold;
    for (let e = 0; e < s.drops; e += 1) Br({ name: "灰烬抽取" }, e, !0);
    St(`<b>灰烬抽取</b>：金币 +${s.gold}，装备 ${s.drops} 件。`, "loot");
  }
  jr();
  const n = ee(r.mapProgress);
  return (
    n % 10 == 0 &&
      import("./chunks/chapter-end-D_9iJp8e.js")
        .then((a) =>
          a.announceChapterEnd({ player: r.player, done: n, title: e.story.chapterTitle, log: St, causes: r.diagnostics?.deaths || [] })
        )
        .catch(console.error),
    import("./chunks/clear-announce-OMp0wCzN.js")
      .then((t) =>
        t.announceMapClear({
          mapName: e.name,
          reveal: e.story.reveal,
          exitText: a.exit,
          nextName: a.next ? Te[a.next].name : "",
          gold: $e.gold,
          marks: $e.marks,
          log: St,
          showToast: Tt
        })
      )
      .catch(console.error),
    !0
  );
}
function Br(e, a = 0, t = !1) {
  const n = K(),
    o = Q(r.difficulty, ee(r.mapProgress), r.abyssBest || 0),
    l = ae({
      source: e,
      mapDrops: n.drops,
      commonDrops: ze,
      roll: a,
      potionDropMult: sr("potionDropMult"),
      goldMult: sr("goldMult"),
      affixExtraPool: "ashen" === o.id ? te : [],
      guaranteeExtraAffix: "ashen" === o.id && Boolean(e?.elite || t),
      forceEquipment: t
    });
  if (l.quality) {
    const e = r.abyssFloor > 0 ? se(r.abyssFloor) : 0;
    re(l, o.qBonus + e);
  }
  (r.abyssFloor > 0 && ne(l, r.abyssFloor),
    r.drops.push(l),
    r.drops.length > 200 && r.drops.splice(0, r.drops.length - 200),
    s("drop", "spawn", {
      from: e.name,
      item: l.name,
      quality: l.quality || null,
      slot: l.slot || null,
      power: l.power ?? null,
      roll: a,
      groundDrops: r.drops.length
    }));
  const i = r.abyssFloor > 0 && oe(l) ? `（深层档位 ×${le(r.abyssFloor).toFixed(2)}）` : "";
  St(`${e.name} 掉落 <b style="color:${l.color}">${l.name}</b>${i}，${oe(l) ? "按 F 拾取" : "走近自动拾取"}。`, "loot");
}
function Nr(e) {
  const a = r?.player?.guideStep;
  if (!a || a >= 99 || a !== (99 === e ? 3 : e - 1)) return;
  r.player.guideStep = e;
  const t = {
    2: "第一步完成。第二步：靠近怪物按 X 普攻（或点击怪物锁定），击败 1 只。",
    3: "战斗完成。第三步：靠近掉落光柱拾取（消耗品自动拾取，装备按 F）。",
    99: "引导完成：清剿普通怪并击败区域首领，前进出口即开启。"
  };
  (t[e] && kr(t[e], e), St(`<b>新手引导${99 === e ? "完成" : `第 ${e}/3 步`}</b>：${t[e]}`, "loot"), Qt(), Ht());
}
function Dr() {
  if (f.paused) return void ("shop" === f.reason && r && Ke() && Pn());
  const e = r.drops.filter((e) => C(r.player, e) < 85);
  if (!e.length) {
    const e = (K().tacticalPoints || []).find((e) => "resource" === e.kind && C(r.player, e) < e.radius),
      a = L();
    if (e && !a.resourceClaimed) {
      a.resourceClaimed = !0;
      const t = 80 + 4 * K().stageNumber,
        s = ra(r.currentMapId, r.abyssFloor);
      return (
        (r.player.gold += t),
        (r.player.potion += s),
        (r.player.marks += 2),
        St(`<b>${e.name}</b>已搜索：生命药水 +${s}、金币 +${t}、首领印记 +2。`, "loot"),
        Tt(`${e.name}已开启，奖励已自动保存`),
        Qt(),
        void Ht()
      );
    }
    const t = (K().tacticalPoints || []).find((e) => "site" === e.kind && C(r.player, e) < e.radius);
    return t
      ? void (function (e) {
          if (!e || "site" !== e.kind) return !1;
          const a = L();
          if (a.siteClaimed) {
            const a = e.name + "已经激活过了";
            return (Tt(a), St(a + "。", "system"), !0);
          }
          const t = ha(e, { player: r.player, hero: P(), entities: r.entities, maxHp: V() });
          (Object.assign(r.player, t.patch), t.clearHazards && (r.hazards = []), t.retarget && A(null));
          const s = t.result;
          ((a.siteClaimed = !0),
            Rt(e.x, e.y, "#b99bea", 22),
            Et("已激活", e.x, e.y - 30, "#d8c5ff", 14),
            St("<b>" + e.name + "</b>已激活：" + s + "。", "loot"),
            i("map", "siteActivated", { point: e.name, effect: e.effect, result: s }),
            Tt(e.name + "：" + s),
            Qt(),
            Ht());
        })(t)
      : Ke()
        ? void Pn()
        : Xe()
          ? void Tt("篝火：停留即可恢复生命与符力，无需按 F")
          : (s("drop", "collectMiss", {
              groundDrops: r.drops.length,
              inventory: (r.inventory || []).length,
              nearestDrop: r.drops.length ? Math.round(Math.min(...r.drops.map((e) => C(r.player, e)))) : null,
              inTown: Ke()
            }),
            void Tt(e ? "秘藏补给箱已被搜索" : "附近没有可拾取物品"));
  }
  r.inventory = r.inventory || [];
  let a = 0,
    t = W(r.inventory);
  (e.forEach((e) => {
    if (!e.kind && "material" !== e.slot && t >= 12) return void St(`<b>${e.name}</b> 未拾取：装备栏已满，先拆解或穿戴一件腾格。`, "warn");
    ((r.drops = r.drops.filter((a) => a.id !== e.id)), (a += 1), "material" !== e.slot && (t += 1), pe.pickup());
    const s = na(e, { player: r.player, hero: P() }),
      n = `拾取 <b style="color:${e.color}">${e.name}</b>，`;
    if (s.toInventory)
      if ("material" === e.slot) {
        r.inventory = oa(r.inventory, e);
        const a = r.inventory.find((a) => a.name === e.name && "material" === a.slot);
        St(`${n}×${a?.count || 1}（已堆叠）。`, "loot");
      } else (r.inventory.push(e), St(`${n}点击背包查看属性。`, "loot"));
    else
      (Object.assign(r.player, s.patch),
        St(
          "health_potion" === s.log.type
            ? `${n}生命药水数量 +1。`
            : "resource_potion" === s.log.type
              ? `${n}恢复 ${s.log.amount} ${P().resourceName}。`
              : "gold" === s.log.type
                ? `${n}获得 ${s.log.amount} 金币。`
                : `${n}首领印记 +3。`,
          "loot"
        ));
  }),
    a || Tt("背包已满：拆解或穿戴后再拾取"),
    a &&
      (i("drop", "collect", {
        count: a,
        items: e.map((e) => e.name),
        inventory: r.inventory.length,
        gold: r.player.gold,
        potion: r.player.potion
      }),
      Nr(99),
      Qt()),
    At(),
    Ct());
}
let zr = !1;
function qr(e) {
  if (!e || "material" === e.slot) return void Tt("材料可交易或用于铸魂，暂不能穿戴");
  const a = r.player.equipment[e.slot],
    t = R(e);
  ((r.player.equipment[e.slot] = e), (r.inventory = (r.inventory || []).filter((a) => a.id !== e.id)), a && r.inventory.push(a));
  const s = r.abyssFloor > 0 && a && a !== e ? Math.min(15, Number(a.enhance) || 0) : 0;
  if (s > (Number(e.enhance) || 0)) {
    const t = 150 * s,
      n = r.player.gold >= t;
    (n && ((e.enhance = s), (a.enhance = 0), (r.player.gold -= t)),
      St(
        n
          ? `<b>强化继承</b>：+${s} → ${e.name}（工费 ${t}）`
          : `<b>强化未继承</b>：金币不足，+${s} 需 ${t}（缺 ${t - (r.player.gold || 0)}）`,
        n ? "loot" : "warn"
      ));
  }
  pe.pickup();
  const n = t
    ? [
        ["攻击", t.before.attack, t.after.attack],
        ["生命", t.before.hp, t.after.hp],
        ["防御", t.before.defense, t.after.defense]
      ]
        .filter(([, e, a]) => e !== a)
        .map(([e, a, t]) => `${e} ${t > a ? "+" : "−"}${Math.abs(t - a)}`)
        .join(" · ")
    : "";
  (St(
    `穿戴 <b style="color:${e.color}">${e.name}</b>，战力 ${S(e)}${e.affixes?.length ? `（含 ${e.affixes.length} 条词缀）` : ""}${n ? `，${n}` : ""}。`,
    "loot"
  ),
    i("equipment", "equip", { slot: e.slot, item: e.name, power: S(e), replaced: a?.name || null, affixes: e.affixes?.length || 0 }),
    Tt(zr ? `${e.name} 已装备` : `${e.name} 已装备，死亡掉落资格仍按绑定与区域规则判定`),
    (zr = !0),
    Qt(),
    Ht());
}
function jr(e = !1) {
  const a = ee(r.mapProgress),
    t = la(a),
    s = r.player.level,
    n = Math.max(0, Number(r.player.migrationLevelFloor) || 0),
    o = n > t.level,
    l = Math.min(Math.max(0, Number(r.player.level) || 0), t.level + 1);
  ((r.player.level = o ? n : Math.max(t.level, l)),
    (r.player.exp = o ? 0 : t.exp),
    (r.player.nextExp = t.nextExp),
    !o && n && delete r.player.migrationLevelFloor,
    t.level > s &&
      !e &&
      ((r.player.skillPoints = (r.player.skillPoints || 0) + p.pointsPerLevel),
      (r.player.hp = V()),
      (r.player.resource = P().resource),
      pe.levelup(),
      St(`<b>等级提升</b>：百图 Lv.${t.level}，每 ${t.mapsPerLevel} 图一级，技能点 +1。`, "loot"),
      i("level", "up", { from: s, to: t.level, completedMaps: a, mapsPerLevel: t.mapsPerLevel, skillPoints: r.player.skillPoints }),
      Tt(`升级成功：Lv.${t.level}（技能点 +1，点右上「技能」升级）`)));
}
function _r(e, a) {
  const t = e.abilities?.passives || [];
  if (!t.length) return;
  const s = Ls(t, "poison");
  s.triggered && ((r.player.poison = ke(r.player.poison + (s.params?.stacks || 1), 0, 5)), Et("中毒", r.player.x, Ft(24), "#a88ce3", 12));
  const n = Ls(t, "slow");
  n.triggered &&
    ((r.player.slowTimer = Math.max(r.player.slowTimer || 0, n.params?.duration || 2)),
    (r.player.slowFactor = n.params?.factor ?? 0.55),
    Et("减速", r.player.x, Ft(30), "#78b6ec", 12),
    Oe.skillFx.push({ key: fa.slow, x: r.player.x, y: r.player.y - 20, life: 0.4, total: 0.4 }));
  const o = Ls(t, "stun");
  o.triggered &&
    ((r.player.attackTimer = Math.max(r.player.attackTimer, o.params?.duration || 0.5)),
    (r.player.stunTimer = Math.max(r.player.stunTimer || 0, o.params?.duration || 0.5)),
    (function () {
      if ((r.player.castWindup || 0) <= 0 || null == r.player.pendingSkill) return !1;
      const e = P().skills[r.player.pendingSkill];
      ((r.player.castWindup = 0),
        (r.player.castTimer = 0),
        (r.player.pendingSkill = null),
        Et("施法被打断", r.player.x, Ft(26), "#f16d66", 12),
        i("skill", "castCancelled", { skill: e?.name, reason: "interrupted" }));
    })(),
    Et("打断", r.player.x, Ft(36), "#f16d66", 12),
    Oe.skillFx.push({ key: fa.stun, x: r.player.x, y: r.player.y - 20, life: 0.4, total: 0.4 }));
  const l = Ls(t, "resourceDrain");
  if (l.triggered) {
    const e = Math.round(r.player.resource * (l.params?.ratio ?? 0.4));
    ((r.player.resource = Math.max(0, r.player.resource - e)), Et(`-${e} 资源`, r.player.x, Ft(42), "#78b6ec", 11));
  }
  const c = Ls(t, "potionLock");
  c.triggered && (r.player.potionLock = Math.max(r.player.potionLock || 0, c.params?.duration || 3));
  const p = Ls(t, "skillLock");
  p.triggered && (r.player.skillLock = Math.max(r.player.skillLock || 0, p.params?.duration || 2));
  const d = Ls(t, "blind");
  (d.triggered &&
    ((r.player.blindTimer = Math.max(r.player.blindTimer || 0, d.params?.duration || 2)),
    (r.player.blindMissChance = d.params?.missChance ?? 0.3),
    Et("致盲", r.player.x, Ft(48), "#a88ce3", 12)),
    t.some((e) => "rageStack" === e.id) && (e.rageStacks = Math.min(Bs.rageStack.max, (e.rageStacks || 0) + 1)));
}
function Gr(e) {
  const a = Ye(),
    t = Xe(),
    n = a || t || Ke(),
    o = [];
  let l = 0;
  if (
    (r.entities.forEach((a) => {
      if (!a.alive || a.friendly) return;
      if (Xa(a)) return;
      const t = a.boss ? qe.boss : qe.normal,
        s = Ma(a, e, t);
      (a.boss && !r.tipB && !s.strike && s.windup > 0 && ((r.tipB = 1), Tt("蓄力可后撤躲避")),
        (a.windup = s.windup),
        (a.windupTotal = s.windupTotal),
        (a.attackCooldown = s.cooldown));
      const i = $s(a.abilities?.attack || "normal", { hpRatio: a.hp / Math.max(1, a.maxHp), rageStacks: a.rageStacks || 0 });
      i.gateMult *= _s(a);
      const c = (a.radius + 70) * i.rangeMult,
        p = !n && C(r.player, a) <= c,
        d = Boolean(a.boss || a.aggro);
      if (s.strike) {
        r.player.attackGate = t.gate * i.gateMult;
        const e = V(),
          s = r.player.hp / Math.max(1, e);
        if (p && r.player.invulnerable <= 0) {
          i.dash > 0 &&
            (function (e, a) {
              const t = K(),
                s = r.player.x - e.x,
                n = r.player.y - e.y,
                o = Math.hypot(s, n) || 1;
              ((e.x = ke(e.x + (s / o) * a, 55, t.width - 55)), (e.y = ke(e.y + (n / o) * a, 55, t.height - 55)));
            })(a, i.dash);
          const e = Fs(a.abilities?.passives),
            t = r.entities.filter((t) => t.alive && !t.friendly && !t.boss && t.name === a.name && t.id !== a.id && C(a, t) <= e).length;
          let n = a.attack * i.damageMult;
          ((n *= Is(a.abilities?.passives, t)), (n *= Hs(a.abilities?.passives, a.hp / a.maxHp)), (n *= As(a.abilities?.passives, s)));
          const o = js(a, r.player.lastSkillAge ?? 99);
          ((n *= o),
            a.boss &&
              ((n *= wa(r.difficulty, a.hp, a.maxHp, ee(r.mapProgress), r.abyssBest || 0)),
              !a.ashPhase &&
                a.hp <= 0.5 * a.maxHp &&
                n > a.attack &&
                ((a.ashPhase = !0), Tt("首领进入灰烬形态：攻击力提升"), St("<b>灰烬形态</b>：首领残血，攻击力 ×1.2。", "loot"))));
          const l = Math.max(1, i.multiHit);
          let c = 0;
          for (let e = 0; e < l; e += 1) {
            const t = $a({ attack: n / l, attackerLevel: a.level, defense: La() });
            ((c += t), (a.attackFlash = 0.18), Et(`-${t}`, r.player.x + he(-10, 10), Ft(6 + 12 * e), "#f16d66", 13));
          }
          (N && console.info(`[dmg] ${a.id} ${c} hits=${l}`),
            r.incomingMult && 1 !== r.incomingMult && (c = Math.max(1, Math.round(c * r.incomingMult))),
            (c = Ta(c, V(), r.abyssFloor)),
            (r.player.hp = Math.max(0, r.player.hp - c)),
            (r.player.hitFlash = 0.2),
            (r.player.guardTimer = 0.35),
            pr("monster", c, a.boss ? "bossNormal" : r.abyssFloor > 0 ? "abyssMob" : "normalMob"),
            (r.player.lastKiller = a.name),
            Rt(r.player.x, r.player.y, "#f16d66", 4),
            o > 1 && Et("回响", r.player.x, Ft(34), "#c79bf0", 12),
            Gs(a, "purge") &&
              (a.purgeCooldown || 0) <= 0 &&
              ((a.purgeCooldown = 6),
              (r.player.charge = 0),
              (r.player.cooldowns = r.player.cooldowns.map((e) => (e > 0 ? Math.min(e + 1.5, 20) : e))),
              Et("净化", r.player.x, Ft(46), "#dff3ff", 12)),
            _r(a),
            i.knockback > 0 &&
              (function (e, a) {
                const t = K(),
                  s = r.player.x - e.x,
                  n = r.player.y - e.y,
                  o = Math.hypot(s, n) || 1;
                ((r.player.x = ke(r.player.x + (s / o) * a, 55, t.width - 55)),
                  (r.player.y = ke(r.player.y + (n / o) * a, 55, t.height - 55)));
              })(a, i.knockback),
            i.pulls &&
              (function (e) {
                const a = K(),
                  t = e.x - r.player.x,
                  s = e.y - r.player.y,
                  n = Math.hypot(t, s) || 1,
                  o = Math.max(0, n - 40);
                ((r.player.x = ke(r.player.x + (t / n) * o, 55, a.width - 55)),
                  (r.player.y = ke(r.player.y + (s / n) * o, 55, a.height - 55)));
              })(a),
            K().boss.poisonStacks &&
              a.boss &&
              ((r.player.poison = ke(r.player.poison + 1, 0, 5)), r.player.poison >= 5 && Tt("毒层已满，靠近水井净化")));
        } else n || ((a.attackFlash = 0.12), Et("落空", a.x, It(a, 6), "#8d9ca0", 11));
        return;
      }
      s.windup > 0 ? (l += 1) : d && p && r.player.invulnerable <= 0 && r.player.attackGate <= 0 && o.push(a);
    }),
    o.length && 1 > l)
  ) {
    const e = o.sort((e, a) => C(r.player, e) - C(r.player, a))[0],
      a = e.boss ? qe.boss : qe.normal,
      t = $s(e.abilities?.attack || "normal", { hpRatio: e.hp / Math.max(1, e.maxHp), rageStacks: e.rageStacks || 0 }),
      s = a.windup * (t.windupMult || 1);
    ((e.windup = s), (e.windupTotal = s));
  }
  if (
    (r.hazards.forEach((a) => {
      if (
        !a.snap &&
        ((a.life -= e),
        a.life <= 0 &&
          ((a.snap = !0),
          (r.hazardStats = r.hazardStats || { detonated: 0, hit: 0 }),
          (r.hazardStats.detonated += 1),
          dr(a.kind || "other", "detonated", 1),
          !n && r.player.invulnerable <= 0 && C(r.player, a) < a.r))
      ) {
        r.hazardStats.hit += 1;
        const e = Ta($a({ attack: a.damage, attackerLevel: a.attackerLevel, defense: La() }), V(), r.abyssFloor);
        ((r.player.hp = Math.max(0, r.player.hp - e)),
          pr("hazard", e, a.bossHazard ? "bossSpecial" : "hazard"),
          dr(a.kind || "other", "hit", 1),
          dr(a.kind || "other", "damage", e),
          s("hazard", "hit", { kind: a.kind || "other", amount: e, hp: Math.round(r.player.hp), poison: r.player.poison || 0 }),
          r.player.hp <= 0 && (r.player.lastKiller = "地面危险区"),
          Et(`-${e}`, r.player.x, Ft(6), "#f16d66", 14),
          Rt(r.player.x, r.player.y, "#f16d66", 6));
      }
    }),
    (r.hazards = r.hazards.filter((e) => !e.snap || e.fade > 0)),
    r.hazards.forEach((a) => {
      a.snap && (a.fade -= e);
    }),
    r.player.poison > 0 && !n && r.player.invulnerable <= 0)
  ) {
    if (((r.player.poisonTimer = (r.player.poisonTimer || 0) - e), r.player.poisonTimer <= 0)) {
      r.player.poisonTimer = 1.2;
      const e = 4 * r.player.poison;
      ((r.player.hp = Math.max(0, r.player.hp - e)),
        pr("poison", e),
        r.player.hp <= 0 && (r.player.lastKiller = "中毒"),
        Et(`-${e}`, r.player.x, Ft(6), "#a88ce3", 12));
    }
  } else
    n &&
      r.player.poison > 0 &&
      ((r.player.poison = Math.max(0, r.player.poison - Math.max(1, Math.ceil(e * (a ? 2 : 1))))),
      (r.player.poisonTimer = 1.2),
      Et(a ? "净化" : t ? "篝火" : "安全区", r.player.x, Ft(14), a ? "#5a7090" : "#62d5c6", 14));
  n &&
    r.player.hp < V() &&
    ((r.player.hp = ke(r.player.hp + Math.max(1, Math.round(0.1 * V() * e)), 0, V())),
    (r.player.resource = ke(r.player.resource + Math.max(1, Math.round(0.08 * P().resource * e)), 0, P().resource)));
  const i = r?.abyssRun?.stats?.regenPctPer5s || 0;
  if (i > 0 && r.player.hp > 0 && r.player.hp < V()) {
    if (((r.player.abyssRegenTimer = (r.player.abyssRegenTimer || 0) + e), r.player.abyssRegenTimer >= 5)) {
      r.player.abyssRegenTimer -= 5;
      const e = Math.max(1, Math.round(V() * i));
      ((r.player.hp = ke(r.player.hp + e, 0, V())), Et(`+${e}`, r.player.x, Ft(6), "#7fd6a0", 12));
    }
  } else r.player.abyssRegenTimer = 0;
  (r.player.hp <= 0 && Wr(), r.player.hp <= 0 && Vr());
}
function Or() {
  return Math.max(0, Number(P()?.emberGuard?.cooldown) || 0);
}
function Wr() {
  const e = Or();
  if (e <= 0) return !1;
  if ((r.player.emberGuardCd || 0) > 0) return !1;
  const a = Math.round(r.player.hp);
  return (
    (r.player.hp = 1),
    (r.player.poison = 0),
    (r.player.poisonTimer = 0),
    (r.player.invulnerable = Math.max(r.player.invulnerable || 0, 1)),
    (r.player.emberGuardCd = e),
    (r.player.emberGuardUsed = (r.player.emberGuardUsed || 0) + 1),
    (r.player.lastKiller = null),
    Et("余烬护体", r.player.x, Ft(18), "#f1c46b", 15),
    St(`<b>余烬护体</b>：致命一击被焰护住，留 1 血并驱散中毒（冷却 ${e} 秒）。`, "loot"),
    Tt("余烬护体：致命一击被挡下"),
    s("emberGuard", "trigger", { beforeHp: a, cd: e }),
    !0
  );
}
function Vr() {
  const e = r.currentMapId,
    a = K().townRect,
    s = { x: a.x + a.w / 2, y: a.y + a.h / 2 };
  ((r.player.deaths = 1 + ~~r.player.deaths), (r.diagnostics ||= ie()));
  const n = r.player.lastKiller || "未知",
    o = (r.entities || []).find((e) => e.boss && e.alive),
    l = (r.hazards || []).filter((e) => !e.snap),
    i = l.find((e) => C(r.player, e) < e.r);
  (r.diagnostics.deaths.push({
    mapId: e,
    killer: n,
    maxHp: V(),
    bossHpPct: o ? Math.round((o.hp / Math.max(1, o.maxHp)) * 100) : null,
    bossPhase: o?.phase || null,
    distanceToBoss: o ? Math.round(C(r.player, o)) : null,
    poison: r.player.poison || 0,
    hazardsActive: l.length,
    underfoot: i?.kind || null,
    level: r.player.level
  }),
    r.diagnostics.deaths.length > 500 && r.diagnostics.deaths.shift());
  const c = ce(e);
  if (c) {
    const e = (r.player.abyssDeathLog ||= []);
    (e.push([c, n.slice(0, 24)]), e.length > 400 && e.shift());
  }
  (t("death", "player", r.diagnostics.deaths[r.diagnostics.deaths.length - 1]), pe.death());
  const p = (r.drops || []).filter((e) => e.source === de),
    d = ue() ? me(r.player.equipment, { x: r.player.x, y: r.player.y }) : null;
  (d &&
    ((r.player.equipment[d.slotKey] = null),
    St(`<b>红名爆装</b>：<b style="color:${d.drop.color}">${d.drop.name}</b> 掉在倒下位置。`, "warn")),
    A(null));
  const u = r.diagnostics.deaths[r.diagnostics.deaths.length - 1];
  St(
    `<b>你在野外倒下</b>（${[u.killer, null != u.bossHpPct && `首领 ${u.bossHpPct}%`, u.poison && `毒 ${u.poison} 层`, u.underfoot && "脚下危险区"].filter(Boolean).join(" · ")}），已返回${K().name}安全营地；当前关卡进度保留。`,
    "warn"
  );
  const m = `已复活：${[u.killer, u.poison && `毒 ${u.poison} 层`, u.underfoot && "脚下危险区"].filter(Boolean).join(" · ")}`,
    h = (e) => Tt(e ? `${m} · ${e}` : m, !0);
  (import("./chunks/death-cause-BgGKns0I.js")
    .then((e) => h(e.reviveTip(r.diagnostics.deaths, r.player, r.inventory, e.REVIVE_TIP_MAX - m.length - 3, K())))
    .catch(() => h("")),
    fr(e, s.x, s.y, !0, !0),
    d && p.push(d.drop),
    r.drops.push(...p),
    Qt());
}
function Ur(e) {
  const a = P(),
    t = K();
  let s = 0,
    n = 0;
  ((h.w || h.arrowup) && (n -= 1),
    (h.s || h.arrowdown) && (n += 1),
    (h.a || h.arrowleft) && (s -= 1),
    (h.d || h.arrowright) && (s += 1),
    (s || n) && (A(null), (r.player.autoAttackId = null)));
  let o = 1;
  (s ||
    n ||
    !I.active ||
    (!I.x && !I.y) ||
    ((s = I.x), (n = I.y), (o = Math.min(1, Math.hypot(s, n))), A(null), (r.player.autoAttackId = null)),
    s || n || !xa || ((s = xa.x - r.player.x), (n = xa.y - r.player.y), Math.hypot(s, n) < 8 && A(null)));
  const l = Math.hypot(s, n) || 1;
  if (s || n) {
    const t = (r.player.slowTimer > 0 && r.player.slowFactor) || 1,
      i = a.speed * sr("moveSpeedMult") * o * t * e;
    ((r.player.moving = !0), (r.player.x += (s / l) * i), (r.player.y += (n / l) * i));
  }
  ((r.player.x = ke(r.player.x, 55, t.width - 55)), (r.player.y = ke(r.player.y, 55, t.height - 55)));
}
function Kr(e) {
  if (ir && ir.target === e.target) return;
  if (ya(e) && !L().completed) {
    const a = U[r.currentMapId],
      t = L(),
      s = [];
    (t.kills < t.need && s.push(`再击败 ${t.need - t.kills} 只普通怪物`), t.bossDefeated || s.push(`击败 ${a.boss}`));
    const n = `前进出口尚未开启：${s.join("，")}`;
    return (
      v("travel-locked", 1e3, "info", "travel", "blocked", {
        from: r.currentMapId,
        to: e.target,
        kills: t.kills,
        need: t.need,
        bossDefeated: Boolean(t.bossDefeated)
      }),
      Tt(n),
      St(n, "warn"),
      void (r.player.x = e.x < K().width / 2 ? e.x + e.w + 70 : e.x - 70)
    );
  }
  const a = Te[e.target];
  if (r.player.level < a.levelMin - 2)
    return (
      (ir = e),
      i("travel", "confirmOpen", { from: r.currentMapId, to: e.target, level: r.player.level, targetLevelMin: a.levelMin }),
      void Pt({ exit: e, target: a })
    );
  Yr(e, a);
}
function Xr(e = !0) {
  const a = (r.drops || []).length;
  if (!a) return;
  const t = `换图清空：还有 ${a} 件掉落没捡${(r.drops || []).some((e) => e.source === de) ? "（含倒下的装备）" : ""}`;
  (St(t, "warn"), e && Tt(t));
}
function Yr(e, a) {
  ((ir = null),
    Xr(),
    pe.travel(),
    i("travel", "enter", {
      from: r.currentMapId,
      to: e.target,
      name: a.name,
      stage: a.stageNumber,
      spawn: { x: Math.round(e.spawn.x), y: Math.round(e.spawn.y) }
    }),
    St(`通过出口前往 <b>${a.name}</b>……`, "loot"),
    fr(e.target, e.spawn.x, e.spawn.y),
    Qt());
}
function Zr() {
  if (!ir) return;
  const e = ir;
  (i("travel", "confirmAccept", { to: e.target, level: r.player.level }), Yr(e, Te[e.target]));
}
function Jr() {
  if (!ir) return;
  const e = ir;
  (i("travel", "confirmCancel", { to: e.target }), (ir = null), Pt(null), (r.player.x = Math.max(60, e.x - 80)), Tt("已取消进入"));
}
function Qr() {
  for (const e of r.entities) e.friendly || e.npc || e.summoned || ((e.alive = !1), (e.hp = e.maxHp), (e.respawn = 0));
  ((r.hazards = []), We(r.player));
}
function en(e) {
  const a = K();
  a.id.startsWith(Se) && L(a.id).completed && Qr();
  const t = r.entities.find((e) => e.boss && e.alive),
    s = Boolean(t && (t.aggro || t.hp < t.maxHp));
  (r.entities.forEach((r) => {
    if (
      ((r.hitFlash = Math.max(0, r.hitFlash - e)),
      (r.attackFlash = Math.max(0, (r.attackFlash || 0) - e)),
      r.armorBreakTimer > 0 && Ee(r, e),
      r.alive && r.burnTimer > 0 && ((r.burnTimer -= e), (r.burnTick = (r.burnTick || 1) - e), r.burnTick <= 0))
    ) {
      r.burnTick += 1;
      const e = r.burnDamage || 1;
      ((r.hp = Math.max(0, r.hp - e)), (r.hitFlash = 0.12), Et(`${e}`, r.x, It(r, 22), "#f0a35e", 11), r.hp <= 0 && Cr(r));
    }
    if (
      r.alive &&
      (function (e, a) {
        if (!e) return 0;
        const t = Math.max(0, (Number(e.paralyzedTimer) || 0) - Math.max(0, Number(a) || 0));
        return ((e.paralyzedTimer = t), t <= 0 && (e.paralyzedSource = null), t);
      })(r, e) > 0
    )
      r.moving = !1;
    else if (r.summoned) an(r, e);
    else {
      if (!r.alive) {
        if (r.summonedMob) return;
        if (a.id.startsWith(Se) && L(a.id).completed) return void (r.respawn = 0);
        if (s && !r.boss && Math.hypot((r.spawnX ?? r.x) - t.x, (r.spawnY ?? r.y) - t.y) < 260) return;
        return (
          (r.respawn -= e),
          void (
            r.respawn <= 0 &&
            ((r.alive = !0),
            (r.hp = r.maxHp),
            (r.windup = 0),
            (r.attackCooldown = r.boss ? 0.8 : he(1.2, 2.9)),
            (r.armorBreakTimer = 0),
            (r.burnTimer = 0),
            (r.paralyzedTimer = 0),
            (r.paralyzedSource = null),
            r.boss &&
              ((r.phase = 1),
              (r.specialTimer = a.boss.specialInterval),
              (r.summonTimer = a.boss.summonInterval || 0),
              St(`<b>首领情报</b>：${r.name} 重新进入场景。`, "warn")))
          )
        );
      }
      (r.boss || tn(r, e), r.boss && sn(r, e));
    }
  }),
    (r.entities = r.entities.filter((e) => e.alive || !(e.summoned || e.summonedMob))));
}
function an(e, a) {
  if (!e.alive) return;
  if (((e.summonLife -= a), e.summonLife <= 0))
    return ((e.alive = !1), Rt(e.x, e.y, "#cfd8cf", 12), void (e.slot || St("骨卫的召唤时限结束，化作骨尘散去。", "warn")));
  e.attackCooldown = Math.max(0, (e.attackCooldown || 0) - a);
  const t = Ve({ guard: e, player: r.player, entities: r.entities }),
    s = { x: r.player.x + (e.twin ? (e.slot ? 42 : -42) : -38), y: r.player.y + (e.twin ? 34 : 30) },
    n = Boolean(t),
    o = n ? t : s,
    l = Math.hypot(o.x - e.x, o.y - e.y);
  if (l > (n ? e.radius + (t.radius || 0) + Ue.summon.attackGap : 6)) {
    const t = n ? 180 : 150;
    ((e.x += ((o.x - e.x) / l) * t * a), (e.y += ((o.y - e.y) / l) * t * a));
  }
  const i = K();
  ((e.x = ke(e.x, 55, i.width - 55)), (e.y = ke(e.y, 55, i.height - 55)));
  const c = e.radius + (t?.radius || 0) + Ue.summon.attackGap;
  t &&
    C(e, t) <= c &&
    e.attackCooldown <= 0 &&
    ((e.attackCooldown = Ue.summon.cooldown), (e.attackFlash = 0.18), $r(t, e.ratio ?? Ue.summon.attackRatio, null, "普通"));
}
function tn(e, a) {
  const t = r.player;
  if (Xa(e)) return void (e.moving = !1);
  ((e.wander += a), (e.purgeCooldown || 0) > 0 && (e.purgeCooldown = Math.max(0, e.purgeCooldown - a)));
  const s = (e.abilities?.passives || []).find((e) => "shieldCycle" === e.id);
  s &&
    ((e.shieldCooldown = Math.max(0, (e.shieldCooldown ?? s.params.cooldown ?? 8) - a)),
    e.shieldCooldown <= 0 &&
      !e.shieldValue &&
      ((e.shieldValue = Math.round(e.maxHp * (s.params.amount ?? 0.3))),
      (e.shieldCooldown = s.params.cooldown ?? 8),
      Et("护盾", e.x, It(e, 20), "#78b6ec", 11)));
  const n = Ke() || Xe() || Ye(),
    o = C(e, t),
    l = Math.hypot(e.x - e.spawnX, e.y - e.spawnY),
    i = e.aggroRange || 190;
  if (
    (!e.aggro && (!e.npc || e.hostile) && !n && t.invulnerable <= 0 && o < i && (e.aggro = !0),
    e.aggro && (o > 1.79 * i || l > 430 || n) && (e.aggro = !1),
    e.windup > 0)
  )
    return;
  let c, p, d;
  if (e.aggro) {
    const a = t.x - e.x,
      s = t.y - e.y,
      r = Math.hypot(a, s) || 1,
      n = Math.max(0, r - 46);
    ((c = e.x + (a / r) * n), (p = e.y + (s / r) * n), (d = 132));
    const o = e.abilities?.passives || [];
    if (o.some((e) => "enrageLowHp" === e.id) || Gs(e, "hunt")) {
      const a = t.hp / Math.max(1, V());
      (o.some((e) => "enrageLowHp" === e.id) && (d *= Cs(o, a)), (d *= Ws(e, a)));
    }
  } else
    ((c = e.spawnX + Math.cos(0.7 * e.wander) * e.patrolRadius), (p = e.spawnY + Math.sin(0.55 * e.wander) * e.patrolRadius), (d = 42));
  const u = c - e.x,
    m = p - e.y,
    h = Math.hypot(u, m);
  ((e.moving = h > 4), h > 4 && ((e.x += (u / h) * d * a), (e.y += (m / h) * d * a)));
  const y = K();
  ((e.x = ke(e.x, 55, y.width - 55)), (e.y = ke(e.y, 55, y.height - 55)));
}
function sn(e, a) {
  const t = K();
  if (Xa(e)) return void (e.moving = !1);
  e.moving = !1;
  const s = e.hp / e.maxHp,
    n = t.boss,
    o = nr || r.chaseRate || 0;
  if (o > 0 && e.alive && r.player && r.player.hp > 0) {
    const n = 0.92 * rn(e, s),
      l = r.player.x - e.x,
      i = r.player.y - e.y,
      c = Math.hypot(l, i) || 1;
    if (c > n) {
      const s = Math.min(P().speed * o * a, c - n);
      ((e.x = ke(e.x + (l / c) * s, 55, t.width - 55)), (e.y = ke(e.y + (i / c) * s, 55, t.height - 55)), (e.moving = !0));
    }
  }
  let l = 1;
  if (
    (n.phases >= 3 ? (l = s > n.phase1Trigger ? 1 : s > n.phase2Trigger ? 2 : 3) : 2 === n.phases && (l = s > n.phase1Trigger ? 1 : 2),
    l !== e.phase)
  ) {
    ((e.phase = l), pe.phase());
    const a =
      n.phases >= 3
        ? 2 === l
          ? "地裂逼迫移动"
          : "吞噬技能书幻影"
        : "pine_forest" === t.id
          ? "落木狂暴"
          : "red_sand_desert" === t.id
            ? "水井净化"
            : "狂暴";
    (St(`<b>${e.name}</b> 进入阶段 ${l}：${a}。`, "warn"),
      N && console.info(`[boss] ${e.id} phase=${l} hpRatio=${Math.round(100 * s)}%`),
      i("boss", "phase", {
        boss: e.id,
        name: e.name,
        phase: l,
        hpRatio: Math.round(100 * s),
        specialInterval: n.specialInterval,
        hazardMult: t.difficulty?.hazardMult || 1,
        attackMult: t.difficulty?.attackMult || 1
      }),
      Tt(`${e.name} 阶段 ${l}：${a}`),
      Rt(e.x, e.y, "#e7b36b", 24),
      (Oe.shake = 0.32),
      (Oe.shakePower = 6),
      Rt(e.x, e.y, "#f16d66", 36));
  }
  if (void 0 !== n.summonMob && 1 === e.phase && ((e.summonTimer -= a), e.summonTimer <= 0)) {
    e.summonTimer = n.summonInterval;
    const a = r.entities.filter((e) => e.alive && !e.boss).length;
    if (a < n.summonMax + 8) {
      const s = t.monsterTypes[n.summonMob];
      (r.entities.push(
        Ze({
          type: s,
          id: `summon-${Date.now()}-${Math.random()}`,
          x: e.x + he(-80, 80),
          y: e.y + he(-60, 60),
          level: t.levelMax,
          windupTotal: qe.normal.windup
        })
      ),
        St(`<b>${e.name}</b> 召唤了一只 ${s.name}。`, "warn"),
        i("boss", "summon", { boss: e.id, mob: s.name, aliveMobs: a, summonMax: n.summonMax, bossPhase: e.phase }),
        Rt(e.x + 60, e.y, "#7a5a3a", 8));
    }
  }
  ((e.specialTimer -= a),
    e.specialTimer <= 0 && e.phase >= 2 && ((e.specialTimer = Math.max(2, n.specialInterval - 0.8 * e.phase)), on(e)));
  const c = C(r.player, e) > rn(e, s);
  r.abyssFloor > 0 && e.alive && r.player.hp > 0 && c
    ? ((e.waveTimer = (e.waveTimer ?? nn.interval) - a),
      e.waveTimer <= 0 &&
        ((e.waveTimer = nn.interval),
        on(e, { atPlayer: !0, damageMult: nn.damageMult, radius: nn.radius, telegraph: nn.telegraph, kind: "wave" }),
        St(`<b>${e.name}</b> 震地追踪：站得太远也会被打。`, "warn")))
    : void 0 !== e.waveTimer && (e.waveTimer = Math.min(nn.interval, e.waveTimer + 2 * a));
}
function rn(e, a = 1) {
  const t = $s(e?.abilities?.attack || "normal", { hpRatio: a, rageStacks: e?.rageStacks || 0 });
  return ((Number(e?.radius) || 0) + 70) * (t.rangeMult || 1);
}
const nn = Object.freeze({ interval: 3.2, damageMult: 0.35, radius: 70, telegraph: 1.2 });
function on(e, a = {}) {
  const t = K(),
    n = t.boss,
    o = "logs" === n.specialKind ? 50 : "devour" === n.specialKind ? 70 : 55,
    l = Number(a.radius) || Number(n.hazardRadius) || o,
    i = t.difficulty?.hazardMult || 1,
    c = Number(n.hazardDamageMult) || 1,
    p = Math.round(1.4 * e.attack * i * c * (Number(a.damageMult) || 1)),
    d = Number(n.hazardCapRatio) || 0.7,
    u = Math.min(p, Math.round(V() * d));
  let m;
  if (a.atPlayer) m = { x: r.player.x, y: r.player.y };
  else if ("logs" === n.specialKind) m = { x: r.player.x + he(-100, 100), y: r.player.y + he(-100, 100) };
  else if ("sting" === n.specialKind) m = { x: r.player.x, y: r.player.y };
  else {
    const a = he(0, 2 * Math.PI);
    m = { x: e.x + Math.cos(a) * he(80, 200), y: e.y + Math.sin(a) * he(80, 200) };
  }
  ((m.r = l),
    (m.life = Number(a.telegraph) || Number(n.hazardTelegraph) || 1.2),
    (m.telegraph = m.life),
    (m.snap = !1),
    (m.fade = 0.5),
    (m.damage = u),
    (m.attackerLevel = e.level),
    (m.kind = a.kind || n.specialKind || "other"),
    (m.bossHazard = !0),
    r.hazards.push(m),
    (r.hazardsSpawned = (r.hazardsSpawned || 0) + 1),
    dr(m.kind, "spawned", 1),
    s("hazard", "spawn", {
      kind: m.kind,
      x: Math.round(m.x),
      y: Math.round(m.y),
      radius: l,
      damage: u,
      bossPhase: e.phase,
      playerDistance: Math.round(C(r.player, m))
    }),
    Math.random() < 0.6 && St(`<b>${e.name}</b> 蓄力中：地面危险区即将爆发，离开红圈！`, "warn"));
}
function ln(e) {
  const a = r.threat;
  if (!a) return;
  const t = Ke() || Ye() || Xe(),
    s = Xs(a, e, { safe: t, maxHp: V(), playerX: r.player.x, playerY: r.player.y });
  for (const e of s) {
    if ("heat" === e.kind) {
      const a = r.player.hp;
      r.player.hp = Math.max(1, r.player.hp - Ta(e.amount, V(), r.abyssFloor));
      const t = Math.max(0, Math.round(a - r.player.hp));
      t > 0 && (pr("threat-heat", t, "threat"), Et(`-${t}`, r.player.x, Ft(6), "#f0a35e", 13));
      continue;
    }
    "storm" !== e.kind
      ? "tide" === e.kind &&
        ((r.player.slowTimer = Math.max(r.player.slowTimer || 0, e.duration)),
        (r.player.slowFactor = Math.min(r.player.slowFactor || 1, e.factor)),
        Et("潮汐", r.player.x, Ft(28), "#6fa8b6", 13))
      : (r.hazards.push({
          x: e.x,
          y: e.y,
          r: e.radius,
          damage: e.damage,
          life: 1.2,
          telegraph: 1.2,
          snap: !1,
          fade: 0.5,
          attackerLevel: r.player.level,
          kind: "storm"
        }),
        (r.hazardsSpawned = (r.hazardsSpawned || 0) + 1),
        dr("storm", "spawned", 1),
        Et("雷暴", e.x, e.y - 20, "#f0d29a", 14),
        v("threat-storm", 3e3, "warn", "threat", "stormSpawn", { x: Math.round(e.x), y: Math.round(e.y) }));
  }
}
function cn(a) {
  if (!r) return;
  if (f.paused) return (r.player && (r.player.moving = !1), void Ht());
  const t = P();
  ((r.player.playSeconds = (r.player.playSeconds || 0) + a),
    (r.player.moving = !1),
    (function () {
      if (!r || !r.drops.length) return;
      const a = r.drops.filter((a) => C(r.player, a) < 60 && a.slot && !e.includes(a.slot));
      if (!a.length) return;
      const t = P();
      for (const e of a) {
        r.drops = r.drops.filter((a) => a.id !== e.id);
        const a = na(e, { player: r.player, hero: t });
        a.toInventory
          ? "material" === e.slot
            ? (r.inventory = oa(r.inventory || [], e))
            : (r.inventory || []).length < 12 && r.inventory.push(e)
          : Object.assign(r.player, a.patch);
      }
      (pe.pickup(),
        i("drop", "autoPickup", { count: a.length, items: a.map((e) => e.name) }),
        St(`自动拾取 ${a.length} 件消耗品 / 材料 / 货币（装备仍需按 F）。`, "loot"),
        Nr(99),
        Qt(),
        At(),
        Ct());
    })(),
    1 === r.player.guideStep &&
      ((r.guideStart ||= { x: r.player.x, y: r.player.y }),
      Math.hypot(r.player.x - r.guideStart.x, r.player.y - r.guideStart.y) > 130 && Nr(2)),
    (r.player.attackTimer = Math.max(0, r.player.attackTimer - a)),
    (r.player.invulnerable = Math.max(0, r.player.invulnerable - a)),
    (r.player.emberGuardCd = Math.max(0, (r.player.emberGuardCd || 0) - a)),
    (r.player.maxHp = Math.max(1, V())),
    (r.player.guardTimer = Math.max(0, (r.player.guardTimer || 0) - a)),
    (r.player.victoryTimer = Math.max(0, (r.player.victoryTimer || 0) - a)),
    (r.player.castTimer = Math.max(0, (r.player.castTimer || 0) - a)),
    (r.player.castWindup || 0) > 0 &&
      ((r.player.castWindup = Math.max(0, r.player.castWindup - a)),
      r.player.castWindup <= 0 &&
        (function () {
          const e = r.player.pendingSkill;
          r.player.pendingSkill = null;
          const a = P().skills[e];
          if (!a) return;
          if ("治疗" !== a.kind && "召唤" !== a.kind) {
            const e = Mr();
            if (!e || !e.alive || C(r.player, e) > 1.25 * a.range)
              return (
                Et("施法落空", r.player.x, Ft(26), "#8d9ca0", 12),
                void i("skill", "castCancelled", { skill: a.name, reason: "lostTarget" })
              );
          }
          const t = Ra(a);
          ((r.player.recovery = t.recovery), Rr(e));
        })()),
    (r.player.recovery = Math.max(0, (r.player.recovery || 0) - a)),
    (r.player.hitFlash = Math.max(0, (r.player.hitFlash || 0) - a)),
    (r.player.slowTimer = Math.max(0, (r.player.slowTimer || 0) - a)),
    (r.player.stunTimer = Math.max(0, (r.player.stunTimer || 0) - a)),
    (r.player.potionLock = Math.max(0, (r.player.potionLock || 0) - a)),
    (r.player.skillLock = Math.max(0, (r.player.skillLock || 0) - a)),
    (r.player.blindTimer = Math.max(0, (r.player.blindTimer || 0) - a)),
    (r.player.lastSkillAge = Math.min(99, (r.player.lastSkillAge ?? 99) + a)),
    r.player.slowTimer <= 0 && (r.player.slowFactor = 1),
    r.player.blindTimer <= 0 && (r.player.blindMissChance = 0),
    (r.player.attackGate = Math.max(0, (r.player.attackGate || 0) - a)),
    (r.player.cooldowns = r.player.cooldowns.map((e) => Math.max(0, e - a))),
    r.player.resource < t.resource && (r.player.resource = ke(r.player.resource + 0.008 * t.resource * a, 0, t.resource)));
  const s = Ia({ count: Oe.combo, timer: Oe.comboTimer }, a);
  ((Oe.combo = s.count),
    (Oe.comboTimer = s.timer),
    (Oe.shake = Math.max(0, Oe.shake - a)),
    (Oe.levelUp = Math.max(0, Oe.levelUp - a)),
    Oe.pierce && ((Oe.pierce.life -= a), Oe.pierce.life <= 0 && (Oe.pierce = null)),
    (Oe.skillFx = (Oe.skillFx || []).filter((e) => (e.life -= a) > 0)),
    Ur(a),
    r.shopOpen && !Ke() && (r.shopOpen = !1),
    en(a),
    (function (e) {
      Oe.fireballs?.length &&
        (Oe.fireballs = Oe.fireballs.filter((a) => {
          const t = a.target;
          if (!t?.alive) return !1;
          const s = t.x - a.x,
            r = t.y - a.y,
            n = Math.hypot(s, r) || 1,
            o = 560 * e;
          if (n <= o + (Number(t.radius) || 0)) {
            const e = $r(t, a.mult || 1, a.name || "火球", a.kind || "火球", a.fxKey);
            if (t.alive && e > 0) {
              const a = Math.max(1, Math.round(0.08 * e));
              ((t.burnDamage = t.burnTimer > 0 ? Math.max(t.burnDamage || 1, a) : a), (t.burnTimer = 3), (t.burnTick = 1));
            }
            return !1;
          }
          return ((a.x += (s / n) * o), (a.y += (r / n) * o), !0);
        }));
    })(a),
    (function () {
      if (!r || f.paused) return;
      const e = r.player.autoAttackId;
      if (!e) return;
      const a = r.entities.find((a) => a.id === e && a.alive);
      a && r.player.targetId === e
        ? C(r.player, a) <= P().range && r.player.attackTimer <= 0 && ((r.player.autoAttackId = null), Tr())
        : (r.player.autoAttackId = null);
    })(),
    ln(a),
    (function (e) {
      r?.healZones?.length &&
        (r.healZones = r.healZones.filter((a) => {
          const t = Fa({ zone: a, player: r.player, dt: e, maxHp: V() });
          if (t.left) return (St("离开生息法阵，持续回复中断。", "warn"), Tt("已离开生息法阵"), !1);
          if (((a.life = t.life), (a.tick = t.tick), t.heal > 0)) {
            const e = Math.max(1, Math.round(t.heal * Js(r.threat, Ke() || Ye() || Xe())));
            ((r.player.hp = ke(r.player.hp + e, 0, V())),
              Et(`+${e}`, r.player.x, Ft(6), "#a88ce3", 15),
              Rt(r.player.x, r.player.y, "#a88ce3", 5));
          }
          return t.active;
        }));
    })(a),
    Gr(a),
    r.particles.forEach((e) => {
      ((e.x += e.vx * a), (e.y += e.vy * a), (e.vy += 90 * a), (e.life -= a));
    }),
    (r.particles = r.particles.filter((e) => e.life > 0)),
    r.texts.forEach((e) => {
      ((e.y += e.vy * a), (e.life -= a));
    }),
    (r.texts = r.texts.filter((e) => e.life > 0)),
    (Zn += 1));
  const n = Math.min(4, Zn),
    o = window.innerWidth <= 760;
  Ht({ worldOnly: o && Zn < 5, detail: n, scheduleHud: o && 5 === Zn });
}
const pn = new Set(["settings", "panel", "shop", "sheet"]);
function dn() {
  return y("settingsModal")?.classList.contains("hidden")
    ? y("skillModal")?.classList.contains("hidden") &&
      y("bestiaryModal")?.classList.contains("hidden") &&
      y("difficultyModal")?.classList.contains("hidden")
      ? document.body.classList.contains("sheet-open")
        ? "sheet"
        : r?.shopOpen && Ke()
          ? "shop"
          : ""
      : "panel"
    : "settings";
}
function un(e, a = "manual") {
  let t = Boolean(e);
  if (!t) {
    const e = dn();
    e && ((t = !0), (a = e));
  }
  if (t === f.paused) {
    if (t && f.reason !== a) {
      f.reason = a;
      const e = y("pauseOverlay");
      (e && e.classList.toggle("hidden", pn.has(a)), i("pause", "reason", { reason: a }));
    }
    return f.paused;
  }
  const s = f.reason;
  ((f.paused = t),
    (f.reason = t ? a : ""),
    t &&
      (Object.keys(h).forEach((e) => delete h[e]),
      (I.x = 0),
      (I.y = 0),
      (I.active = !1),
      A(null),
      r?.player && (r.player.autoAttackId = null),
      r?.player && (r.player.moving = !1)));
  const n = y("pauseOverlay");
  (n && n.classList.toggle("hidden", !t || pn.has(a)), document.body.classList.toggle("paused", t));
  const o = y("pauseBtn");
  return (
    o && (o.classList.toggle("active", t), o.setAttribute("aria-pressed", String(t))),
    i("pause", t ? "paused" : "resumed", { reason: t ? a : s, frame: Kn }),
    t || ((or = performance.now()), "panel" !== s && "shop" !== s && "sheet" !== s && Tt("继续游戏")),
    f.paused
  );
}
function mn() {
  return f.paused && "shop" === f.reason
    ? Bn()
    : f.paused && "sheet" === f.reason
      ? (document.getElementById("itemSheetClose")?.click(), f.paused)
      : un(!f.paused, "manual");
}
var hn;
function yn() {
  const e = Qt();
  (i("save", "manual", { ok: e, map: r.currentMapId, level: r.player.level }),
    e
      ? (Tt("进度已保存在本机浏览器"), St("进度已保存：下次打开可继续当前进度。", "loot"))
      : t("save", "manualFailed", { map: r.currentMapId }));
}
Wt =
  "function" ==
  typeof (hn = (e) => {
    const a =
      "quota" === e
        ? "保存失败：浏览器存储已满；请点“导出”备份当前进度"
        : "futureVersion" === e
          ? "存档来自更新版本，已禁止覆盖；请刷新页面或点“重置”开新档"
          : "externalNewer" === e
            ? "其他标签进度更靠前，已暂停保存"
            : "保存失败：浏览器存储不可用；请点“导出”备份当前进度";
    (Tt(a), St(a, "warn"));
  })
    ? hn
    : null;
let fn = !1;
async function gn() {
  try {
    const e = (function () {
      ((jt = null), (Gt = !1));
      let e = null,
        s = a;
      try {
        ((e = localStorage.getItem(a)), e || ((e = localStorage.getItem(o)), (s = o)), e || ((e = localStorage.getItem(l)), (s = l)));
      } catch (e) {
        return ((jt = "storageUnavailable"), t("save", "readFailed", { message: String(e && e.message ? e.message : e) }), null);
      }
      const r = Xt(e, s);
      if (r.ok)
        return (
          (_t = e),
          i("save", "read", {
            bytes: e.length,
            fromVersion: r.result.fromVersion,
            migrated: r.result.migrated,
            classId: r.parsed.classId,
            level: r.parsed.player?.level ?? null,
            map: r.parsed.currentMapId || null
          }),
          r.result
        );
      if (
        ("empty" === r.issue
          ? i("save", "readEmpty")
          : t("save", r.issue, { bytes: e.length, source: s, classId: r.parsed?.classId || null, version: r.parsed?.saveVersion ?? 2 }),
        "migrateFailed" === r.issue && Number(r.parsed?.saveVersion) > 4)
      )
        return ((jt = "futureVersion"), (Gt = !0), null);
      const n = (function (e) {
          try {
            return localStorage.getItem(e);
          } catch (a) {
            return (t("save", "storageGetFailed", { key: e, message: String(a?.message || a) }), null);
          }
        })(Dt),
        c = Xt(n, Dt);
      if (c.ok) {
        _t = n;
        try {
          localStorage.setItem(a, n);
        } catch (e) {
          t("save", "backupRestoreWriteFailed", { message: String(e && e.message ? e.message : e) });
        }
        return (
          t("save", "backupRecovered", {
            bytes: n.length,
            fromVersion: c.result.fromVersion,
            classId: c.parsed.classId,
            level: c.parsed.player?.level ?? null,
            source: s
          }),
          { ...c.result, backupRecovered: !0 }
        );
      }
      return "empty" === r.issue && "empty" === c.issue
        ? ((jt = null), null)
        : ((function (e, a) {
            if (e)
              try {
                (localStorage.setItem(zt, e.slice(0, qt)), t("save", "corruptPreserved", { bytes: e.length, source: a }));
              } catch (e) {
                t("save", "corruptPreserveFailed", { source: a, message: String(e?.message || e) });
              }
          })(e || n, e ? s : Dt),
          (jt = "empty" === r.issue ? c.issue : r.issue),
          null);
    })();
    if (!e) {
      const e = (function () {
        const e = jt;
        return ((jt = null), e);
      })();
      return (
        "futureVersion" === e
          ? Tt("存档来自更新版本，已禁止覆盖；请刷新页面或点“重置”开新档")
          : e && (console.warn(`[oneknife999] 存档读取失败（${e}），已回退到新档`), Tt("存档读取失败，已回退到新档，请重新选择职业")),
        i("save", "loadSkipped", { reason: e || "noValidSave" }),
        !1
      );
    }
    ("undefined" != typeof performance && performance.mark && performance.mark("maps_init_start"),
      Qn(),
      await (async function (e) {
        try {
          await Promise.all([er(), x(), De(e)]);
        } catch (e) {
          throw ((fn = !0), e);
        }
      })(e.saved?.classId),
      "undefined" != typeof performance && performance.mark && performance.mark("maps_init_end"));
    const { saved: s, migrated: n, fromVersion: c } = e;
    if (e.backupRecovered) {
      const e = "主存档损坏，已从上一份备份恢复进度";
      (Tt(e), St(e, "warn"), i("save", "backupRestored", { fromVersion: c, level: s.player?.level ?? null }));
    }
    (Ae(Ce(s.classId)), Object.assign(r.player, s.player));
    const p = Pe();
    ((r.player.cooldowns = O(r.player.cooldowns, p)),
      (r.player.skillLevels = O(r.player.skillLevels, p)),
      (r.player.previewSkill = null),
      (r.player.equipment = s.equipment || s.player.equipment || {}),
      (r.player.skillPoints = s.player.skillPoints || 0),
      (r.player.sin = s.player.sin || 0),
      (r.player.deaths = s.player.deaths || 0),
      (r.player.guideStep = s.player.guideStep && s.player.guideStep < 99 ? s.player.guideStep : 99),
      (r.inventory = Be(s.inventory)),
      (r.mapProgress = s.mapProgress || {}),
      (r.difficulty = s.difficulty || "normal"),
      (r.bestiary = s.bestiary || {}),
      (r.abyssBest = Math.max(0, Math.min(9999, Math.floor(Number(s.abyssBest) || 0)))),
      (r.abyssFloor = Math.max(0, Math.min(r.abyssBest, Math.floor(Number(s.abyssFloor) || 0)))),
      (r.abyssRun = s.abyssRun || null),
      s.quest && s.currentMapId && !r.mapProgress[s.currentMapId] && (r.mapProgress[s.currentMapId] = s.quest),
      jr(!0));
    let d = "ash_outskirts";
    if (s.currentMapId && (Te[s.currentMapId] || s.currentMapId.startsWith(Se)) && ((d = s.currentMapId), !Te[d])) {
      const e = ce(d);
      e >= 1 && e <= (r.abyssFloor || 0)
        ? Ne(e)
        : ((d = "ash_outskirts"), t("save", "abyssRestoreFallback", { floor: e, abyssFloor: r.abyssFloor || 0 }));
    }
    return (
      i("save", "loadReady", {
        fromVersion: c,
        migrated: n,
        classId: r.classId,
        level: r.player.level,
        map: d,
        inventory: r.inventory.length,
        difficulty: r.difficulty,
        clearedMaps: ee(r.mapProgress)
      }),
      d.startsWith(Se) && r.abyssRun?.blessings?.length && (await tr()),
      fr(d, r.player.x || 480, r.player.y || 780, !0),
      d.startsWith(Se) && Qt(),
      3 !== r.player.guideStep ||
        r.drops.length ||
        (r.drops.push({
          id: `guide-drop-${Date.now()}`,
          name: "回元露",
          kind: "resource_potion",
          slot: "consumable",
          quality: "blue",
          glyph: "露",
          color: "#7fb6d9",
          desc: "拾取后恢复 35% 怒气/法力",
          x: (r.player.x || 480) + 70,
          y: r.player.y || 780,
          source: "引导补给"
        }),
        St("引导补给已放在角色附近：走近光柱即可拾取。", "loot")),
      y("classModal").classList.add("hidden"),
      br(),
      n ? (Qt(), St(`v${c} 存档已迁移到 v4：旧档保留，进度继续。`, "loot")) : St("已恢复本机进度：服务器规则仍以当前版本为准。", "loot"),
      !0
    );
  } catch (e) {
    return fn
      ? (t("boot", "assetLoadFailed"), window.__oneknifeShowBootError?.("资源加载失败，请重试。"), !1)
      : (n("save", "loadFailed", { message: String(e && e.message ? e.message : e), stack: String((e && e.stack) || "").slice(0, 400) }),
        console.warn("[oneknife999] 存档读取失败，已回退到新档：", e),
        !1);
  }
}
function vn() {
  (t("save", "reset", { map: r?.currentMapId || null, classId: r?.classId || null, level: r?.player?.level || null }),
    (function () {
      ((jt = null), (_t = null), (Gt = !1));
      for (const e of [a, Dt, zt, o, l])
        try {
          localStorage.removeItem(e);
        } catch (a) {
          t("save", "clearFailed", { key: e, message: String(a && a.message ? a.message : a) });
        }
    })(),
    Ae(null),
    y("classModal").classList.remove("hidden"),
    document.body.classList.add("class-pending"),
    Tt("旧存档已清除，请选择职业开始新的边境旅程"));
}
function bn() {
  (y("classOptions")
    .querySelectorAll("button.class-option")
    .forEach((e) => {
      "1" !== e.dataset.bound && ((e.dataset.bound = "1"), e.addEventListener("click", () => xr(e.dataset.class)));
    }),
    "undefined" != typeof performance && performance.mark && performance.mark("boot:interactive"));
}
function kn() {
  const e = "shop" === f.reason && Boolean(r?.shopOpen);
  if (f.paused && !e) return;
  if (!r || r.player.potion <= 0) return void Tt("生命药水已用完");
  if ((r.player.potionLock || 0) > 0) return void Tt(`药水回复被封锁（剩余 ${r.player.potionLock.toFixed(1)} 秒）`);
  const a = V();
  if (r.player.hp >= a) return void Tt("生命值已满");
  ((r.player.potion -= 1), N && (lr += 1));
  const t = Fe(r.difficulty, ee(r.mapProgress), r.abyssBest || 0, K()?.stageNumber || 0, r.classId, K()?.abyssFloor || 0).healMult,
    s = Math.round(0.32 * a * t * Zs(r.threat, Ke() || Ye() || Xe())),
    n = r.player.hp;
  ((r.player.hp = ke(r.player.hp + s, 0, a)),
    i("item", "potion", {
      hpBefore: Math.round(n),
      hpAfter: Math.round(r.player.hp),
      maxHp: a,
      restored: Math.round(r.player.hp - n),
      left: r.player.potion
    }),
    pe.potion(),
    Et(`+${s}`, r.player.x, Ft(6), "#78b6ec", 15),
    St(`使用生命药水，恢复 ${s} 点生命。`),
    Qt());
}
const xn = 0,
  Mn = 2;
let wn = null;
function $n(e) {
  return Cn("enhanceItem", [e, wn]);
}
function Ln(e) {
  return Cn("salvageItem", [e]);
}
function Tn() {
  return Cn("salvageWeakItems", []);
}
function Sn() {
  if (!r) return;
  const e = ee(r.mapProgress);
  if (e < 100) return (i("abyss", "blocked", { reason: "locked", cleared: e }), void Tt(`无尽深层需通关百图后解锁（当前 ${e}/100）`));
  if ((r.abyssFloor || 0) > 0 && ce(r.currentMapId) > 0) {
    const e = U[r.currentMapId],
      a = r.mapProgress?.[r.currentMapId];
    if (!a?.completed) {
      const t = a?.bossDefeated ? "已击破" : "尚未击破";
      return (
        Tt(`第 ${r.abyssFloor} 层尚未完成：普通怪 ${a?.kills || 0}/${e?.kills || 5}，${e?.boss || "回响"}${t}`),
        void i("abyss", "gateLocked", {
          reason: "floorIncomplete",
          floor: r.abyssFloor,
          kills: a?.kills || 0,
          need: e?.kills || 5,
          bossDefeated: Boolean(a?.bossDefeated)
        })
      );
    }
  }
  const a = ga(r.abyssBest, r.mapProgress);
  if (!va(a))
    return (i("abyss", "enterBlocked", { reason: "sealed", floor: a, max: ka }), void Tt(`${ba}：深层当前开放到 F${ka}，F${a} 暂不可进入`));
  ((r.abyssFloor = a),
    (r.abyssBest = Math.max(r.abyssBest || 0, a)),
    r.currentMapId?.startsWith(Se) || (r.abyssReturnMapId = r.currentMapId));
  const t = Ne(a),
    s = t.id,
    n = { x: t.townRect.x + t.townRect.w / 2, y: t.townRect.y + t.townRect.h / 2 };
  (i("abyss", "enter", { floor: a, mapId: s, best: r.abyssBest, bossFloor: Ea(a), level: r.player.level, cleared: e }),
    Xr(!1),
    fr(s, n.x, n.y, !0));
  const o = Ea(a),
    l = `品质 +${se(a)} 档 · 战力 +${Math.round(100 * (le(a) - 1))}%`;
  (St(`<b>深层第 ${a} 层</b>：${t.name}，${l}。${o ? "首领层，击败后深入。" : "清完后点目标卡或按 T 深入。"}`, "warn"),
    Tt(`深层第 ${a} 层${o ? " · 首领层" : ""}${cr ? ` · 限带 ${cr} 瓶` : ""}`),
    Qt(),
    Ht());
}
function En() {
  if (!r) return;
  const e = Math.max(0, Number(r.abyssFloor) || 0);
  if (!e) return;
  const a = r.abyssRun,
    t = Te[Te[r.abyssReturnMapId] ? r.abyssReturnMapId : Je[Je.length - 1]] || Te[Je[0]];
  ((r.abyssFloor = 0),
    (r.abyssRun = null),
    i("abyss", "leave", { floor: e, best: r.abyssBest || 0, to: t.id }),
    St(`<b>已离开深层</b>：F${e} 的本趟祝福清空，最深纪录 F${r.abyssBest || 0} 保留。`, "warn"),
    import("./chunks/abyss-run-recap-CueqzW1q.js")
      .then((t) => t.showAbyssRunRecap({ run: a, floor: e, best: r.abyssBest || 0 }))
      .catch(console.error));
  const s = { x: t.townRect.x + t.townRect.w / 2, y: t.townRect.y + t.townRect.h / 2 };
  (fr(t.id, s.x, s.y, !0), Qt(), Ht());
}
function Rn(e) {
  if (!r) return;
  const a = qa.find((a) => a.id === e);
  if (!a) return;
  const t = ee(r.mapProgress),
    s = r.abyssBest || 0;
  if (!ja(a, t, s)) {
    const e = _a(a, t, s);
    return (i("difficulty", "blocked", { reason: "locked", tier: a.id, cleared: t, abyssBest: s }), void Tt(`难度需${e}`));
  }
  (r.difficulty || "normal") !== a.id
    ? (i("difficulty", "switch", { from: r.difficulty || "normal", to: a.id, cleared: t, unlocked: Ga(t, s).map((e) => e.id) }),
      (r.difficulty = a.id),
      St(`<b>难度切换</b>：${a.label} —— ${a.desc}。`, "warn"),
      Tt(`难度已切换为「${a.label}」`),
      fr(r.currentMapId, r.player.x, r.player.y, !0),
      Qt(),
      Ht())
    : Tt(`当前已是「${a.label}」`);
}
let In = null,
  Fn = null,
  Hn = 0;
function An() {
  return Fn
    ? Promise.resolve(Fn)
    : (In ||
        (In = (Hn ? import(`./chunks/shop-ui.js?shopRetry=${Hn}`) : import("./chunks/shop-ui.js"))
          .then((e) => ((Fn = e), e))
          .catch((e) => {
            throw (
              (In = null),
              t("shop", "uiLoadFailed", { message: String(e?.message || e) }),
              Tt("界面加载失败：请刷新页面（F5）后重试"),
              ot(
                "界面加载失败",
                () => (
                  (Hn += 1),
                  An().then(() => {
                    (it(), Tt("界面已恢复：再按 F 开店"));
                  })
                )
              ),
              e
            );
          })),
      In);
}
function Cn(e, a) {
  return An()
    .then((n) =>
      n[e](
        {
          getState: () => r,
          nearTown: Ke,
          showToast: Tt,
          renderAll: Ht,
          logDebug: s,
          logInfo: i,
          logWarn: t,
          log: St,
          persistGame: Qt,
          sfx: pe,
          textAt: Et,
          floatYAbovePlayer: Ft,
          activeHero: P,
          setPaused: un,
          pauseState: f
        },
        ...a
      )
    )
    .catch((a) => (s("shop", "uiCallFailed", { name: e, message: String(a?.message || a) }), null));
}
function Pn() {
  return Cn("toggleShop", []);
}
function Bn() {
  return Cn("closeShop", []);
}
function Nn(e) {
  return Cn("buyMarksGood", [e]);
}
function Dn(e) {
  return Cn("buyGoods", [e]);
}
function zn(e) {
  return Cn("reforgeEquipped", [e]);
}
function qn(e, a) {
  return Cn("toggleReforgeLock", [e, a]);
}
function jn(e) {
  return Cn("upgradeSkill", [e]);
}
function _n(e) {
  return Cn("setSummonRune", [e]);
}
let Gn = null,
  On = 0;
function Wn() {
  return (
    Gn ||
    (Gn = (On ? import(`./chunks/save-io.js?saveRetry=${On}`) : import("./chunks/save-io.js"))
      .then((e) => (it(), e))
      .catch((e) => {
        throw (
          (Gn = null),
          t("save", "ioLoadFailed", { message: String(e?.message || e) }),
          Tt("存档界面加载失败：请刷新页面（F5）后重试"),
          ot(
            "存档界面加载失败",
            () => (
              (On += 1),
              Wn().then(() => {
                (it(), Tt("存档界面已恢复"));
              })
            )
          ),
          e
        );
      }))
  );
}
async function Vn() {
  return (await Wn()).exportSave(Qt, Jt, a, 4, r, Tt, i, t);
}
async function Un(e) {
  return (await Wn()).importSave(a, c, Zt, os, Tt, i, t, e);
}
let Kn = 0,
  Xn = 0,
  Yn = !1,
  Zn = 0,
  Jn = !1;
function Qn() {
  if (Jn) return;
  Jn = !0;
  const e = document.createElement("link");
  ((e.rel = "stylesheet"),
    (e.href = `game-deferred.css?v=${rr.slice(-2)}`),
    (e.dataset.deferredCss = "1"),
    e.addEventListener("load", () => {
      requestAnimationFrame(() => {
        try {
          (wt(), Ht());
        } catch (e) {
          console.warn("[boot] deferred css 后重绘失败", e);
        }
      });
    }),
    document.head.appendChild(e));
}
function eo(e) {
  for (const a of document.querySelectorAll(`img[${e}]`)) a.hasAttribute("src") || ((a.src = a.getAttribute(e)), a.removeAttribute(e));
}
if (
  (window.addEventListener(
    "oneknife:boot-ready",
    () => {
      window.matchMedia && window.matchMedia("(min-width: 761px)").matches
        ? eo("data-boot-src")
        : "function" == typeof requestIdleCallback
          ? requestIdleCallback(() => eo("data-boot-src"), { timeout: 2500 })
          : setTimeout(() => eo("data-boot-src"), 1200);
    },
    { once: !0 }
  ),
  window.addEventListener(
    "oneknife:first-frame",
    () => {
      setTimeout(() => {
        (Qn(), eo("data-status-src"), eo("data-ui-src"));
      }, 700);
    },
    { once: !0 }
  ),
  N)
) {
  const { installE2EBridge: e } = await import("./chunks/e2e-bridge-BYZJwV0s.js");
  e({
    state: () => r,
    travel: () => ir,
    enhanceRoll: (e) => (wn = e),
    potions: () => lr,
    traceEvents: function (e = 300) {
      return mt ? pt.traceEvents(e) : [];
    },
    spriteCacheStats: function () {
      return mt ? pt.spriteCacheStats() : { sprites: 0, spriteMB: 0, tints: 0, tintMB: 0, inFlight: 0 };
    },
    clearTraceEvents: function () {
      mt && pt.clearTraceEvents();
    },
    loadMap: fr,
    setPaused: un,
    pauseState: f,
    castSkill: Er,
    renderAll: Ht,
    normalAttack: Tr,
    usePotion: kn,
    mapsLoaded: k,
    mapsStats: X,
    loadMaps: x,
    activeMap: K,
    mapProgress: L,
    spriteHeight: Nt,
    getCamera: function (e = Lt()) {
      return mt ? pt.getCamera(e) : { x: 0, y: 0, scale: e };
    },
    getViewScale: Lt,
    worldView: function () {
      return mt ? pt.worldView() : { scale: 1, visibleW: 0, visibleH: 0, mapW: 0, mapH: 0 };
    },
    persistGame: Qt,
    doTravel: Yr,
    updateEntities: en,
    checkMapCompletion: Pr,
    defeat: Cr,
    die: Vr,
    advanceGuide: Nr,
    spawnDrop: Br,
    applyParalysis: Ka,
    enhanceItem: $n,
    salvageItem: Ln,
    getViewZoom: $t,
    activeHero: P,
    MAP_CLEAR_RULES: U,
    playerMaxHp: V,
    equipmentSlotCount: W,
    normalizeSkillSlots: O,
    isParalyzed: Xa,
    dumpLogs: G,
    logsText: _,
    logStats: j,
    clearLogs: q,
    loggerConfig: z,
    configureLogger: D
  });
}
const ao = window.__oneknifePendingClass;
((ao && c[ao]) || bn(),
  (function () {
    m();
    const a = () => {
      (w(), window.removeEventListener("pointerdown", a), window.removeEventListener("keydown", a));
    };
    (window.addEventListener("pointerdown", a),
      window.addEventListener("keydown", a),
      window.addEventListener("keydown", (e) => {
        const a = e.key.toLowerCase();
        if (F.action) {
          if ((e.preventDefault(), "escape" === a)) return ((F.action = null), Bt(), void Tt("已取消改键"));
          const t = H(F.action, a);
          return t.ok ? ((F.action = null), Bt(), Ht(), void Tt(`已绑定：${t.key.toUpperCase()}`)) : void Tt(t.error);
        }
        ((h[a] = !0),
          ["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(a) && e.preventDefault(),
          "escape" === a &&
            (Jr(),
            y("settingsModal").classList.add("hidden"),
            y("skillModal").classList.add("hidden"),
            y("bestiaryModal").classList.add("hidden"),
            y("difficultyModal").classList.add("hidden"),
            r?.shopOpen && Bn(),
            f.paused && un(!1),
            bs(),
            Ht()));
        const t = g(a);
        if (!t) return;
        v(`key-${t}`, 250, "debug", "input", "action", { action: t, key: a });
        const s = "skillUpgrade" === t || "mute" === t || "keybind" === t;
        var n;
        r || s
          ? !f.paused || s || (f.paused && "shop" === f.reason && "pickup" === t) || (f.paused && "shop" === f.reason && "potion" === t)
            ? ("attack" === t && Tr(),
              "potion" === t && kn(),
              "pickup" === t && Dr(),
              "ultimate" === t && Ir(),
              "skillUpgrade" === t && (y("skillModal").classList.toggle("hidden"), bs(), Ht()),
              "travel" === t && fs(),
              /^skill[1-6]$/.test(t) && Er(Number(t.slice(5)) - 1))
            : Tt(((n = dn() || f.reason), gs[n] || "现在不能操作：先关掉打开的窗口（Esc）"))
          : Tt("请先选择职业开始游戏");
      }),
      window.addEventListener("keyup", (e) => {
        h[e.key.toLowerCase()] = !1;
      }),
      ct.addEventListener("pointerdown", (e) => {
        if (f.paused) return;
        const a = Mt(e),
          t = r?.entities
            .filter((e) => e.alive && !e.friendly)
            .sort((e, a) => (a.boss ? 1 : 0) - (e.boss ? 1 : 0))
            .find((e) => ks(a, e));
        t
          ? wr(t)
          : (r?.player && (r.player.autoAttackId = null),
            v("click-move", 200, "debug", "input", "moveOrder", { x: Math.round(a.x), y: Math.round(a.y) }),
            A(a));
      }),
      ct.addEventListener("pointerup", () => {}),
      ct.addEventListener("pointermove", (e) => {
        if (!r || f.paused) return;
        const a = Mt(e),
          t = r.entities
            .filter((e) => e.alive && !e.friendly)
            .sort((e, a) => (a.boss ? 1 : 0) - (e.boss ? 1 : 0))
            .find((e) => ks(a, e));
        ((r.hoveredEntityId = t?.id || null), (ct.style.cursor = t ? "pointer" : "crosshair"));
      }),
      ct.addEventListener("pointerleave", () => {
        (r && (r.hoveredEntityId = null), (ct.style.cursor = "crosshair"));
      }),
      y("skillBar").addEventListener("pointerdown", (e) => {
        const a = e.target.closest("[data-skill]");
        a && a.classList.add("tooltip-suppressed");
      }),
      y("skillBar").addEventListener("pointerout", (e) => {
        const a = e.target.closest("[data-skill]");
        a && !a.contains(e.relatedTarget) && a.classList.remove("tooltip-suppressed");
      }),
      y("skillBar").addEventListener("click", (e) => {
        const a = e.target.closest("[data-skill]");
        a && Er(Number(a.dataset.skill));
      }),
      y("skillBar").addEventListener("pointerover", (e) => {
        const a = e.target.closest("[data-skill]");
        a && !a.disabled && r && (r.player.previewSkill = Number(a.dataset.skill));
      }),
      y("skillBar").addEventListener("pointerleave", () => {
        r && (r.player.previewSkill = null);
      }),
      y("normalAttackBtn").addEventListener("click", Tr));
    let t = null;
    const s = () => {
      (t && clearInterval(t), (t = null), y("normalAttackBtn").classList.remove("holding"));
    };
    (y("normalAttackBtn").addEventListener("pointerdown", (e) => {
      (e.preventDefault(),
        y("normalAttackBtn").classList.add("tooltip-suppressed"),
        t ||
          (Tr(),
          (t = setInterval(() => {
            if (!r) return;
            const e = r.entities.find((e) => e.id === r.player.targetId && e.alive);
            e && C(r.player, e) <= P().range && Tr();
          }, 100)),
          y("normalAttackBtn").classList.add("holding")));
    }),
      window.addEventListener("pointerup", s),
      window.addEventListener("pointercancel", s),
      y("normalAttackBtn").addEventListener("pointerleave", () => {
        y("normalAttackBtn").classList.remove("tooltip-suppressed");
      }),
      y("potionBtn").addEventListener("click", kn),
      y("saveBtn").addEventListener("click", yn),
      y("resetBtn").addEventListener("click", (e) => {
        (e.preventDefault(), l());
      }),
      y("muteBtn").addEventListener("click", () => {
        const e = b();
        (xs(), Ms(), Tt(e ? "音效已关闭" : "音效已开启"));
      }),
      xs(),
      y("exportBtn").addEventListener("click", Vn));
    const n = o({ selector: "[data-abyss-leave]", message: "再点一次「离开深层」：本趟祝福清空，最深纪录保留", onConfirm: () => En() });
    function o({ selector: e, message: a, onConfirm: t, armedLabel: s = "", idleLabel: r = "", resolveMessage: n = null }) {
      let o = 0,
        l = null,
        i = null,
        c = "";
      const p = () => [...document.querySelectorAll(e)],
        d = (e, a = null) => {
          (a ? [a] : p()).forEach((a) => {
            (a.classList.toggle("confirming", e),
              s && (a.textContent = e ? s : r),
              e
                ? ((a.dataset.confirm = "1"), a.setAttribute("aria-label", c || ""))
                : (delete a.dataset.confirm, a.removeAttribute("aria-label")));
          });
        },
        u = () => {
          ((o = 0), (i = null), (c = ""), l && clearTimeout(l), (l = null), d(!1));
        },
        m = (e = null) => {
          const s = e || p()[0];
          if (!s) return;
          if ((e ? i === s : performance.now() < o) && performance.now() < o) return (u(), void t(s));
          i && i !== s && u();
          const r = n ? n(s) : a;
          r &&
            ((o = performance.now() + 5e3), (i = e ? s : null), (c = r), d(!0, e), Tt(r), l && clearTimeout(l), (l = setTimeout(u, 5e3)));
        };
      return ((m.clear = u), m);
    }
    (y("regionList").addEventListener("click", (e) => {
      const a = e.target.closest("[data-abyss-leave]");
      a ? n(a) : e.target.closest("[data-abyss-enter]") && Sn();
    }),
      y("importBtn").addEventListener("click", () => i()),
      y("importFile").addEventListener("change", (e) => {
        const a = e.target.files?.[0];
        (a && Un(a), (e.target.value = ""));
      }));
    const l = o({ selector: '#resetBtn, [data-save-action="reset"]', message: "再点一次「重置」会清除本地存档，无法恢复", onConfirm: vn }),
      i = o({
        selector: '#importBtn, [data-save-action="import"]',
        message: "再点一次「导入」会用所选文件覆盖当前存档",
        onConfirm: () => y("importFile").click()
      });
    (document.querySelectorAll("[data-save-action]").forEach((e) => {
      e.addEventListener("click", () => {
        if ("reset" === e.dataset.saveAction) return void l();
        if ("import" === e.dataset.saveAction) return void i();
        const a = { export: "exportBtn", save: "saveBtn" }[e.dataset.saveAction];
        a && y(a).click();
      });
    }),
      y("skillBtn").addEventListener("click", () => {
        (y("skillModal").classList.toggle("hidden"), bs(), Ht());
      }),
      y("difficultyBtn").addEventListener("click", () => {
        (y("difficultyModal").classList.toggle("hidden"), bs(), Ht());
      }),
      y("difficultyModal").addEventListener("click", (e) => {
        if (e.target.closest("[data-close-difficulty]")) return (y("difficultyModal").classList.add("hidden"), bs(), void Ht());
        const a = e.target.closest("[data-pick-difficulty]");
        a && !a.disabled && (Rn(a.dataset.pickDifficulty), Ht());
      }),
      y("bestiaryBtn").addEventListener("click", () => {
        (k() || x().catch(() => {}), y("bestiaryModal").classList.toggle("hidden"), bs(), Ht());
      }),
      y("bestiaryModal").addEventListener("click", (e) => {
        e.target.closest("[data-close-bestiary]") && (y("bestiaryModal").classList.add("hidden"), bs(), Ht());
      }),
      y("settingsBtn").addEventListener("click", () => {
        ((F.action = null),
          r?.shopOpen && Bn(),
          y("skillModal").classList.add("hidden"),
          bs(),
          y("settingsModal").classList.toggle("hidden"),
          r && (y("settingsModal").classList.contains("hidden") ? "settings" === f.reason && un(!1) : un(!0, "settings")),
          Ms(),
          Bt());
      }),
      y("settingsModal").addEventListener("click", (e) => {
        const a = e.target.closest("[data-keybind-action]");
        if (a) return ((F.action = a.dataset.keybindAction), Bt(), void Tt("请按下新的按键（Esc 取消）"));
        const t = e.target.closest("[data-view-zoom]");
        if (t)
          return (
            (s = Number(t.dataset.viewZoom)),
            (yt = Number(s) || 1),
            mt && pt.setViewZoom(yt),
            Ms(),
            Ht(),
            void Tt(`画面缩放 ${Math.round(100 * $t())}%`)
          );
        var s;
        e.target.closest("[data-close-settings]") &&
          ((F.action = null), y("settingsModal").classList.add("hidden"), "settings" === f.reason && un(!1), Bt());
      }),
      y("pauseBtn").addEventListener("click", () => {
        (mn(), Ht());
      }),
      y("pauseOverlay").addEventListener("click", () => un(!1)),
      y("pauseOverlay").addEventListener("keydown", (e) => {
        ("Enter" !== e.key && " " !== e.key) || un(!1);
      }),
      document.addEventListener("visibilitychange", () => {
        document.hidden && r && !f.paused && un(!0, "background");
      }),
      y("keybindReset").addEventListener("click", () => {
        (M(), (F.action = null), Bt(), Ht(), Tt("键位已恢复默认（普攻 X）"));
      }),
      y("skillModal").addEventListener("click", (e) => {
        if (e.target.closest("[data-close-modal]")) return (y("skillModal").classList.add("hidden"), bs(), void Ht());
        const a = e.target.closest("[data-upgrade-skill]");
        a && jn(Number(a.dataset.upgradeSkill));
        const t = e.target.closest("[data-summon-rune]");
        t && _n(t.dataset.summonRune);
      }),
      y("travelConfirm").addEventListener("click", (e) => {
        (e.target.closest("[data-travel-ok]") && Zr(), e.target.closest("[data-travel-cancel]") && Jr());
      }),
      y("inventoryHint").addEventListener("click", () =>
        Tt("背包装备会影响战力，锁定只防误操作，不提供死亡保护（长按背包格查看详情 / 拆解）")
      ),
      (function () {
        const e = y("joystickPad"),
          a = y("joystickKnob");
        let t = null;
        const s = (t) => {
            const s = e.getBoundingClientRect(),
              r = s.width / 2;
            let n = t.clientX - (s.left + s.width / 2),
              o = t.clientY - (s.top + s.height / 2);
            const l = Math.hypot(n, o);
            l > r && ((n = (n / l) * r), (o = (o / l) * r));
            const i = n / r,
              c = o / r;
            ((I.x = Math.abs(i) < 0.15 ? 0 : i),
              (I.y = Math.abs(c) < 0.15 ? 0 : c),
              (I.active = !0),
              (a.style.transform = `translate(${Math.round(n)}px, ${Math.round(o)}px)`),
              e.classList.add("active"));
          },
          r = (s) => {
            s.pointerId === t &&
              ((t = null), (I.x = 0), (I.y = 0), (I.active = !1), (a.style.transform = "translate(0, 0)"), e.classList.remove("active"));
          };
        (e.addEventListener("pointerdown", (a) => {
          null === t && ((t = a.pointerId), e.setPointerCapture(a.pointerId), s(a), a.preventDefault());
        }),
          e.addEventListener("pointermove", (e) => {
            e.pointerId === t && s(e);
          }),
          e.addEventListener("pointerup", r),
          e.addEventListener("pointercancel", r));
      })());
    let c = 0,
      p = null,
      d = 0;
    y("inventoryGrid").addEventListener("click", (e) => {
      const a = e.target.closest("[data-salvage-weak]");
      if (a) return void _(a);
      const t = e.target.closest("[data-salvage-id]");
      if (t) return void _(t);
      if (performance.now() < d) return;
      const s = e.target.closest("[data-item-index]");
      s && ("flex" === u?.style.display && z(), qr((r.inventory || [])[Number(s.dataset.itemIndex)]));
    });
    const u = y("itemSheet");
    let $ = "";
    const L = () => (r.inventory || []).find((e) => e.id === $) || null;
    function T() {
      r && ("flex" !== u?.style.display ? "sheet" === f.reason && un(!1) : un(!0, "sheet"));
    }
    const N = o({
        selector: "#itemSheetSalvage",
        message: "再点一次「确认拆解」：返还 1 黑铁矿石与 10% 价值金币，装备会消失",
        armedLabel: "确认拆解？",
        idleLabel: "拆解",
        onConfirm: () => {
          const e = L();
          (z(), e && Ln(e.id));
        }
      }),
      D = () => N.clear();
    function z() {
      (($ = ""),
        D(),
        u && ((u.style.display = "none"), (u.style.bottom = "0px")),
        document.body.classList.remove("sheet-open"),
        document.body.style.removeProperty("--sheet-h"),
        T());
    }
    function q(e) {
      const a = R(e);
      if (!a) return "";
      const t = (e, a) => (e === a ? `${a}` : `${e}→${a}`);
      return `装备后：攻击 ${t(a.before.attack, a.after.attack)} · 生命 ${t(a.before.hp, a.after.hp)} · 防御 ${t(a.before.defense, a.after.defense)}`;
    }
    (y("itemSheetEquip").addEventListener("click", () => {
      const e = L();
      (z(), e && qr(e));
    }),
      y("itemSheetSalvage").addEventListener("click", () => N()),
      y("itemSheetClose").addEventListener("click", z));
    const j = () => {
      (c && (clearTimeout(c), (c = 0)), (p = null));
    };
    (y("inventoryGrid").addEventListener("pointerdown", (a) => {
      const t = a.target.closest(".inventory-slot");
      if (!t || t.classList.contains("empty") || a.target.closest("[data-salvage-id]")) return;
      const s = Number(t.dataset.itemIndex);
      ((p = { x: a.clientX, y: a.clientY, index: s }),
        (c = setTimeout(() => {
          c = 0;
          const a = p;
          if (((p = null), !a)) return;
          const s = (r.inventory || [])[a.index];
          s &&
            ((d = performance.now() + 700),
            navigator.vibrate?.(12),
            (function (a, t = "") {
              if (!a || !u) return;
              (($ = a.id), D());
              const s = "material" === a.slot;
              y("itemSheetName").textContent = `${a.name}${a.enhance ? ` +${a.enhance}` : ""}`;
              const n = S(a);
              y("itemSheetMeta").textContent = s
                ? `材料 ×${a.count || 1}`
                : `有效战力 ${n}（${(function (a, t) {
                    if (!e.includes(a.slot)) return "消耗品";
                    const s = (r.player.equipment || {})[a.slot];
                    if (!s) return `该部位空着，穿上就是 +${t}`;
                    const n = t - S(s);
                    return n > 0 ? `比当前穿戴 +${n}` : n < 0 ? "比当前穿戴 −" + -n : "与当前穿戴同级";
                  })(a, n)}）`;
              const o = (a.affixes || []).map((e) => `${e.label} +${e.value}${e.percent ? "%" : ""}`).join("、");
              y("itemSheetDesc").textContent = [a.desc || "", o ? `词缀：${o}` : "", q(a), String(t || "")].filter(Boolean).join("　·　");
              const l = y("itemSheetEquip");
              ((l.style.display = s ? "none" : ""),
                (l.textContent = "consumable" === a.slot ? "使用" : "穿戴"),
                (y("itemSheetSalvage").style.display = e.includes(a.slot) ? "" : "none"),
                (u.style.display = "flex"),
                document.body.classList.add("sheet-open"),
                document.body.style.setProperty("--sheet-h", `${Math.round(u.getBoundingClientRect().height)}px`),
                T());
            })(s, t.dataset.sheetNote));
        }, 480)));
    }),
      y("inventoryGrid").addEventListener("pointermove", (e) => {
        p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 10 && j();
      }));
    for (const e of ["pointerup", "pointercancel", "pointerleave"]) y("inventoryGrid").addEventListener(e, j);
    document.addEventListener("keydown", (e) => {
      "Escape" === e.key && "flex" === u?.style.display && z();
    });
    const _ = o({
        selector: "[data-salvage-id],[data-salvage-weak]",
        resolveMessage: (e) =>
          e.dataset.salvageWeak
            ? `再次点击确认：把 ${e.dataset.salvageWeak} 件更弱的装备全部拆解（带套装的已跳过）`
            : "再次点击「拆」确认：返还 1 黑铁矿石与 10% 价值金币，装备会消失",
        onConfirm: (e) => (e.dataset.salvageWeak ? (z(), Tn()) : Ln(e.dataset.salvageId))
      }),
      G = o({
        selector: "[data-equip-slot]",
        resolveMessage: (e) => {
          const a = e.dataset.equipSlot,
            t = r?.player?.equipment?.[a];
          if (!t) return (Tt(`${E[a]?.label || a}部位还没有穿戴装备`), "");
          const s = B(t, r.player.gold, r.inventory || []);
          return s.canEnhance
            ? `再次点击「${E[a]?.label || a}」强化 +${(t.enhance || 0) + 1}：消耗 ${s.cost} 金币，成功率 ${Math.round(100 * s.rate)}%`
            : (Tt(s.reason), "");
        },
        onConfirm: (e) => $n(e.dataset.equipSlot)
      });
    (y("equipmentGrid").addEventListener("click", (e) => {
      const a = e.target.closest("[data-equip-slot]");
      a && G(a);
    }),
      y("shopClose").addEventListener("click", Bn),
      y("shopPotionBtn").addEventListener("click", () => {
        (kn(), Ht());
      }),
      y("travelBtn").addEventListener("click", fs),
      y("interactBtn").addEventListener("click", Dr),
      y("shopCard").addEventListener("click", (e) => {
        const a = e.target.closest("[data-buy]");
        if (a) return void Dn(a.dataset.buy);
        const t = e.target.closest("[data-buy-marks]");
        if (t) return void Nn(t.dataset.buyMarks);
        const s = e.target.closest("[data-reforge]");
        s && zn(s.dataset.reforge);
        const r = e.target.closest("[data-reforge-lock]");
        if (r) {
          const [e, a] = r.dataset.reforgeLock.split(":");
          qn(e, Number(a));
        }
      }));
  })(),
  import("./chunks/overlay-metrics-IXgSVIG0.js").then((e) => e.trackActionBarHeight()).catch(() => {}),
  import("./chunks/scroll-hint-BkIpB-Cm.js").then((e) => e.initScrollHints()).catch(() => {}),
  import("./chunks/objective-dock-Cah09mDO.js").then((e) => e.initObjectiveDock()).catch(() => {}),
  window.addEventListener("resize", () =>
    (function () {
      if (mt) return pt.scheduleResize();
      requestAnimationFrame(() => bt());
    })()
  ),
  Y(() =>
    r
      ? {
          map: r.currentMapId,
          stage: U[r.currentMapId]?.stageNumber ?? null,
          cls: r.classId,
          lv: r.player.level,
          hp: Math.round(r.player.hp),
          maxHp: V(),
          frame: Kn,
          abyss: r.abyssFloor || 0,
          diff: r.difficulty || "normal"
        }
      : { boot: !0, frame: Kn }
  ),
  Z(),
  J(),
  i("boot", "ready", {
    version: rr,
    testMode: N,
    fastForward: ta,
    abilities: Oa,
    logLevel: z().level,
    logCapacity: z().capacity,
    maps: k() ? Je.length : "lazy"
  }),
  "undefined" != typeof performance && performance.mark && performance.mark("boot:save-ready"));
const to = await gn(),
  so = !to && fn;
if (
  (to && xt().catch((e) => console.warn("[oneknife999] 绘制层加载失败：", e)),
  to ||
    so ||
    (ao && c[ao]
      ? ((window.__oneknifePendingClass = null), await xr(ao))
      : (y("classModal").classList.remove("hidden"), i("boot", "chooseClassPrompt"))),
  !so)
) {
  (requestAnimationFrame(function e(a) {
    if (!vr) return void requestAnimationFrame(e);
    if (0 === Kn && !ht) return void requestAnimationFrame(e);
    !Yn &&
      mt &&
      ((Yn = !0),
      "undefined" != typeof performance && performance.mark && performance.mark("boot:first-frame"),
      window.dispatchEvent(new Event("oneknife:first-frame")));
    const t = Math.min((a - or) / 1e3 || 0, 0.05);
    ((or = a),
      (Kn += 1),
      t > 0.1 &&
        ((Xn += 1),
        v("slow-frame", 1e3, "warn", "perf", "slowFrame", {
          dtMs: Math.round(1e3 * t),
          frame: Kn,
          slowTotal: Xn,
          entities: r?.entities?.length ?? 0,
          particles: r?.particles?.length ?? 0,
          drops: r?.drops?.length ?? 0
        })),
      cn(t),
      requestAnimationFrame(e));
  }),
    document.getElementById("bootSplash")?.classList.add("hidden"),
    (window.__oneknifeGameBooted = !0),
    window.dispatchEvent(new Event("oneknife:boot-ready")),
    import("./chunks/save-sync.js").then(({ installSaveSync: e }) => e(Ut, Tt)).catch(() => {}),
    "undefined" != typeof performance && performance.mark && performance.mark("boot:splash-hidden"));
  const e = N && "1" === new URLSearchParams(location.search).get("sw");
  (!N || e) &&
    "serviceWorker" in navigator &&
    ["https:", "http:"].includes(location.protocol) &&
    navigator.serviceWorker.register(`sw.js?v=${rr.slice(-2)}`).catch((e) => {
      console.warn("[oneknife999] SW 注册失败（不影响游戏）：", e);
    });
}
export {
  nn as WAVE_RULES,
  Nr as advanceGuide,
  _r as applyOnHitPassives,
  Dn as buyGoods,
  Nn as buyMarksGood,
  Jr as cancelTravel,
  Er as castSkill,
  Pr as checkMapCompletion,
  xr as chooseClass,
  Bn as closeShop,
  Dr as collectDrops,
  Zr as confirmTravel,
  dn as coveredPauseReason,
  ur as createEntities,
  Fr as currentLevelCap,
  Cr as defeat,
  Vr as die,
  Or as emberGuardCooldown,
  $n as enhanceItem,
  Sn as enterAbyss,
  qr as equipItem,
  Vn as exportSave,
  Mr as findTarget,
  Un as importSave,
  En as leaveAbyss,
  gn as loadGame,
  fr as loadMap,
  Ur as movePlayer,
  Tr as normalAttack,
  Ir as oneMoment,
  Gr as playerDamage,
  zn as reforgeEquipped,
  tr as refreshAbyssRunStats,
  vn as resetGame,
  $r as resolveDamage,
  Ln as salvageItem,
  Tn as salvageWeakItems,
  yn as saveGame,
  wr as selectTarget,
  Rn as setDifficulty,
  un as setPaused,
  _n as setSummonRune,
  bn as setupClasses,
  Br as spawnDrop,
  on as spawnHazard,
  jr as syncCampaignGrowth,
  mn as togglePause,
  qn as toggleReforgeLock,
  Pn as toggleShop,
  Wr as tryEmberGuard,
  Kr as tryTravel,
  cn as update,
  sn as updateBoss,
  en as updateEntities,
  tn as updateMonsterAI,
  an as updateSummon,
  ln as updateThreat,
  jn as upgradeSkill,
  kn as usePotion
};
