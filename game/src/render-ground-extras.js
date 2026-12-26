// 0.11.357：地图静态装饰的懒包（从 chunks/render.js 搬出——首屏余量只剩 505B）。
// 为什么可以懒加载：这两块只画在**离屏静态地面层**（buildGroundLayer → paintGroundLayer），
// 每张图只构建一次，不是每帧热路径；首帧缺它们最多几百毫秒，懒包到位后由 render.js 置空
// groundLayer 触发一次重建即补齐。
// 依赖 routePoint 来自 geometry.js；roundedRect 只有 4 行，直接本地写一份，
// 不为 4 行把 render.js 的导出面做大。
import { routePoint } from "./geometry.js";

function roundedRect(target, x, y, width, height, radius) {
  target.beginPath();
  target.roundRect(x, y, width, height, radius);
}

export function drawRouteGuides(target, map) {
  const ctx = target;
  const plan = map.routePlan;
  if (!plan) return;
  ctx.save();
  const label = (text, x, y, color = "#e7b36b") => {
    ctx.font = "600 11px sans-serif";
    const width = ctx.measureText(text).width + 16;
    ctx.fillStyle = "rgba(8, 16, 20, .78)";
    roundedRect(ctx, x - width / 2, y - 14, width, 22, 3);
    ctx.fill();
    ctx.strokeStyle = `${color}88`;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.textAlign = "center";
    ctx.fillText(text, x, y + 1);
  };
  const start = { x: map.townRect.x + map.townRect.w / 2, y: map.townRect.y + map.townRect.h / 2 };
  const entry = plan.bossEntry || { x: map.boss.x - 120, y: map.boss.y };
  ctx.fillStyle = "rgba(231, 179, 107, .75)";
  ctx.strokeStyle = "rgba(231, 179, 107, .62)";
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 8]);
  ctx.beginPath();
  ctx.moveTo(entry.x, entry.y);
  ctx.lineTo(map.boss.x, map.boss.y);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.arc(entry.x, entry.y, 16, 0, Math.PI * 2);
  ctx.stroke();
  label("首领入口", entry.x, entry.y - 22, "#f3b1a8");
  if (plan.branchEntry) {
    ctx.fillStyle = "rgba(98, 213, 198, .8)";
    ctx.strokeStyle = "rgba(98, 213, 198, .75)";
    ctx.beginPath();
    ctx.arc(plan.branchEntry.x, plan.branchEntry.y, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    label("支路入口", plan.branchEntry.x, plan.branchEntry.y - 22, "#62d5c6");
    label("主路", Math.round((start.x + entry.x) / 2), Math.round((start.y + entry.y) / 2) - 34, "#e7b36b");
  } else if (plan.type === "zigzag") {
    label("折返战线", Math.round((start.x + entry.x) / 2), Math.round((start.y + entry.y) / 2) - 34, "#e7b36b");
  } else {
    label("主路", Math.round((start.x + entry.x) / 2), Math.round((start.y + entry.y) / 2) - 34, "#e7b36b");
  }
  if (map.specialRect?.tier === "chapter")
    label("章末决战战区", map.specialRect.x + map.specialRect.w / 2, map.specialRect.y - 16, "#f3b1a8");
  (plan.encounterBands || []).forEach((band, index) => {
    const route = band.route === "branch" ? map.branchPath : map.paths?.[0];
    if (!route) return;
    const point = routePoint(route, (band.from + band.to) / 2, band.route === "branch" ? 54 : -54);
    ctx.strokeStyle = band.route === "branch" ? "rgba(98, 213, 198, .5)" : "rgba(231, 179, 107, .45)";
    ctx.fillStyle = band.route === "branch" ? "#62d5c6" : "#e7b36b";
    ctx.setLineDash([3, 5]);
    ctx.beginPath();
    ctx.arc(point.x, point.y, 19, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = "9px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(`${index + 1} · ${band.label} · ${band.count}只`, point.x, point.y + 3);
  });
  ctx.textAlign = "start";
  ctx.restore();
}

export function drawSiteDetails(target, map) {
  const ctx = target;
  if (!map.siteStyle) return;
  const boss = map.boss;
  const rect = map.specialRect;
  ctx.save();
  ctx.strokeStyle = map.palette.specialBorder;
  ctx.fillStyle = map.palette.roadHi;
  ctx.lineWidth = 5;
  const post = (x, y, width = 18, height = 64) => {
    ctx.fillRect(x - width / 2, y - height / 2, width, height);
    ctx.strokeRect(x - width / 2, y - height / 2, width, height);
  };
  const ring = (radius) => {
    ctx.beginPath();
    ctx.arc(boss.x, boss.y, radius, 0, Math.PI * 2);
    ctx.stroke();
  };
  if (map.siteStyle.arena === "outpost") {
    [
      [rect.x + 35, rect.y + 35],
      [rect.x + rect.w - 35, rect.y + 35],
      [rect.x + 35, rect.y + rect.h - 35],
      [rect.x + rect.w - 35, rect.y + rect.h - 35]
    ].forEach(([x, y]) => post(x, y, 24, 80));
  } else if (map.siteStyle.arena === "trail") {
    ctx.setLineDash([18, 14]);
    ring(118);
    ctx.setLineDash([]);
  } else if (map.siteStyle.arena === "stockade") {
    ctx.setLineDash([28, 10]);
    ctx.strokeRect(rect.x + 22, rect.y + 22, rect.w - 44, rect.h - 44);
    ctx.setLineDash([]);
  } else if (map.siteStyle.arena === "ravine") {
    for (let offset = -150; offset <= 150; offset += 75) {
      post(boss.x + offset, rect.y + 32, 34, 82);
      post(boss.x + offset, rect.y + rect.h - 32, 34, 82);
    }
  } else if (map.siteStyle.arena === "altar") {
    [74, 126, 184].forEach(ring);
  } else if (map.siteStyle.arena === "maze") {
    [
      [-180, -120, 190, 22],
      [20, -55, 190, 22],
      [-145, 45, 190, 22],
      [55, 115, 180, 22]
    ].forEach(([dx, dy, width, height]) => {
      ctx.fillRect(boss.x + dx, boss.y + dy, width, height);
      ctx.strokeRect(boss.x + dx, boss.y + dy, width, height);
    });
  } else if (map.siteStyle.arena === "court") {
    [-155, -80, 80, 155].forEach((offset) => {
      post(boss.x + offset, boss.y - 135, 20, 72);
      post(boss.x + offset, boss.y + 135, 20, 72);
    });
  } else if (map.siteStyle.arena === "gate") {
    post(boss.x - 105, boss.y, 40, 230);
    post(boss.x + 105, boss.y, 40, 230);
    ctx.fillRect(boss.x - 105, boss.y - 118, 210, 24);
  } else if (map.siteStyle.arena === "sanctum") {
    [62, 122, 180].forEach(ring);
    for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 4)
      post(boss.x + Math.cos(angle) * 150, boss.y + Math.sin(angle) * 150, 13, 38);
  } else if (map.siteStyle.arena === "throne") {
    ring(190);
    for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 3)
      post(boss.x + Math.cos(angle) * 170, boss.y + Math.sin(angle) * 170, 24, 82);
    ctx.strokeRect(boss.x - 55, boss.y - 46, 110, 92);
  }
  ctx.restore();
}
