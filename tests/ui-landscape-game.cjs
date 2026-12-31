// 0.11.35 横屏矮视口战斗布局：
// 568×320 / 640×360 / 480×320 进游戏后，顶栏与动作条之间必须真的留给画布，
// canvas 不能是 0 高；动作条压成单行、侧栏只保留 58px 玩家条，四个技能与摇杆都要可点。
// 0.11.37：首访引导 Toast 不再与顶部引导条重复；普通 Toast 移到地图栏右侧，不压玩家条。
// 0.11.43：宽度上限由 760 放到 1000——844×390（iPhone 12–15 横屏）与 892×412（主流安卓横屏）
//           原先落在桌面布局里，画布只有 450×148、引导条吃掉 36%，现在一并纳入矩阵断言。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { browserLaunchOptions } = require("./browser-options.cjs");
const { ensureDeferredCss } = require("./game-entry.cjs");

const BASE_URL = process.env.ONEKNIFE_URL || "http://127.0.0.1:4174/?e2e=1";
const VIEWPORTS = [
  { name: "landscape-568x320", width: 568, height: 320 },
  { name: "landscape-640x360", width: 640, height: 360 },
  { name: "landscape-480x320", width: 480, height: 320 },
  { name: "landscape-844x390", width: 844, height: 390 },
  { name: "landscape-892x412", width: 892, height: 412 }
];

async function enterGame(page) {
  await page.waitForFunction(
    () => {
      const modal = document.querySelector("#classModal");
      return modal && !modal.classList.contains("hidden") && document.querySelectorAll("#classOptions .class-option").length === 3;
    },
    { timeout: 30000 }
  );
  await page.evaluate(() => document.querySelector('[data-class="taoist"]')?.click());
  await page.waitForFunction(() => window.__ONEKNIFE_E2E__?.snapshot?.()?.classId === "taoist", {
    timeout: 20000
  });
  // 等职业揭示动画结束，避免量到 body.class-revealing 的过渡态。
  await page.waitForFunction(() => !document.body.classList.contains("class-revealing"), { timeout: 8000 });
  await page.waitForTimeout(250);
  // 0.11.81：HUD/动作条几何全在 deferred 里，此前靠 250ms 猜样式到没到。
  await ensureDeferredCss(page);
  // 0.11.202：目标卡停靠是懒包，量几何前等它就绪。
  await page.waitForFunction(() => document.documentElement.dataset.objectiveDock === "1", { timeout: 5000 }).catch(() => {});
  // 0.11.500：新手引导条由首帧渲染后才挂上，负载高时比 250ms 的等待更晚。等它真的出现再量。
  await page
    .waitForFunction(() => !document.querySelector("#guideBanner")?.classList.contains("hidden"), { timeout: 10000 })
    .catch(() => {});
}

function readLayout(page) {
  return page.evaluate(() => {
    const rect = (node) => {
      const box = node.getBoundingClientRect();
      return {
        left: Number(box.left.toFixed(1)),
        top: Number(box.top.toFixed(1)),
        right: Number(box.right.toFixed(1)),
        bottom: Number(box.bottom.toFixed(1)),
        width: Number(box.width.toFixed(1)),
        height: Number(box.height.toFixed(1))
      };
    };
    const hit = (node) => {
      const box = node.getBoundingClientRect();
      const target = document.elementFromPoint((box.left + box.right) / 2, (box.top + box.bottom) / 2);
      return Boolean(target && node.contains(target));
    };
    const canvas = document.querySelector("#gameCanvas");
    const skills = [...document.querySelectorAll(".skill-stack .skill-button")];
    const guide = document.querySelector("#guideBanner");
    const guideText = document.querySelector("#guideText");
    const guideRange = document.createRange();
    guideRange.selectNodeContents(guideText);
    return {
      viewport: { width: innerWidth, height: innerHeight },
      scrollWidth: document.documentElement.scrollWidth,
      topbar: rect(document.querySelector(".topbar")),
      // 0.11.57：顶栏按钮的热区伪元素曾横向撑到 46px，在 2px 间距下压住右邻居；
      // 这里按「按钮右缘内 2px 必须命中自己」直接量。
      topButtons: [...document.querySelectorAll(".top-actions .icon-button")]
        .filter((button) => button.offsetParent)
        .map((button) => {
          const box = button.getBoundingClientRect();
          const hitAt = (x) => document.elementFromPoint(x, (box.top + box.bottom) / 2)?.closest("button")?.id || "";
          return {
            id: button.id,
            width: Math.round(box.width),
            centerHit: hitAt((box.left + box.right) / 2),
            rightHit: hitAt(box.right - 2)
          };
        }),
      layout: rect(document.querySelector(".game-layout")),
      canvasWrap: rect(document.querySelector(".canvas-wrap")),
      canvas: { ...rect(canvas), bufferWidth: canvas.width, bufferHeight: canvas.height },
      objective: rect(document.querySelector("#mapObjective")),
      // 0.11.56：≤560 宽时目标块隐藏，目标卡必须把「当前 x/y」一起显示出来。
      objectiveText: (() => {
        const node = document.querySelector("#mapObjectiveText");
        return { shown: getComputedStyle(node).display !== "none", text: node.textContent.trim() };
      })(),
      // 0.11.202：极矮横屏档目标卡停靠进地图栏后，长文案（#mapObjectiveText）让位，
      // 进度改由 .objective-checks（「○ 普通怪 3/8」）承担。
      objectiveChecks: (() => {
        const node = document.querySelector("#mapObjectiveChecks");
        const style = getComputedStyle(node);
        return { shown: style.display !== "none" && style.visibility !== "hidden", text: node.textContent.replace(/\s+/g, " ").trim() };
      })(),
      objectiveDocked: document.querySelector(".map-objective")?.classList.contains("objective-docked") ?? false,
      guide: {
        ...rect(guide),
        hidden: guide.classList.contains("hidden"),
        text: guideText.textContent.trim(),
        fontSize: getComputedStyle(guide).fontSize,
        textClientWidth: guideText.clientWidth,
        textScrollWidth: guideText.scrollWidth,
        lineRects: guideRange.getClientRects().length
      },
      sidePanel: rect(document.querySelector(".side-panel")),
      actionBar: rect(document.querySelector(".action-bar")),
      joystick: { ...rect(document.querySelector(".joystick")), centerHits: hit(document.querySelector(".joystick")) },
      // 0.11.397：目标块三行原是 8/10/8px，8px 汉字在手机上糊成一团；抬到 9/11/9.5 后
      // 这里把三行字号与「块内不裁切」一起钉住，防止后续压缩行高时又被压回 8px。
      targetBlock: (() => {
        const node = document.querySelector(".target-block");
        if (!node) return null;
        const eyebrow = node.querySelector(".eyebrow");
        const name = node.querySelector("strong");
        const hint = node.querySelector("#targetHint");
        const fs = (el) => (el && getComputedStyle(el).display !== "none" ? parseFloat(getComputedStyle(el).fontSize) : null);
        return {
          ...rect(node),
          eyebrowFs: fs(eyebrow),
          nameFs: fs(name),
          hintFs: fs(hint),
          boxOverflow: node.scrollHeight - node.clientHeight,
          hintOverflow: hint ? hint.scrollWidth - hint.clientWidth : 0
        };
      })(),
      normalAttack: (() => {
        const node = document.querySelector("#normalAttackBtn");
        const nameEl = node?.querySelector("strong");
        const descEl = node?.querySelector("small");
        return {
          ...rect(node),
          centerHits: hit(node),
          // 0.11.393：「100% 攻击」原来 8px 且被 keep-all 折成两行（加「普攻」共三行）。
          // 现在按钮 48 → 58px、文案 9px、nowrap 单行；这里把字号与「不折行 / 不裁切」一起钉住。
          nameFs: nameEl ? parseFloat(getComputedStyle(nameEl).fontSize) : null,
          descFs: descEl ? parseFloat(getComputedStyle(descEl).fontSize) : null,
          descLines: descEl ? Math.round(descEl.getBoundingClientRect().height / parseFloat(getComputedStyle(descEl).lineHeight)) : null,
          descOverflow: descEl ? descEl.scrollWidth - descEl.clientWidth : 0,
          boxOverflow: node ? node.scrollHeight - node.clientHeight : 0
        };
      })(),
      potion: {
        ...rect(document.querySelector("#potionBtn")),
        centerHits: hit(document.querySelector("#potionBtn")),
        // 0.11.53：48px 宽曾是「图标 14 + 药水 22 + 数量 6 + 间距/内边」，内容 43 > 内部 40，
        // scrollWidth 比 clientWidth 大 3px，最右数量被 overflow:hidden 裁掉；这里直接量死。
        scrollWidth: document.querySelector("#potionBtn").scrollWidth,
        clientWidth: document.querySelector("#potionBtn").clientWidth
      },
      skills: skills.map((button) => {
        const nameEl = button.querySelector("strong");
        const costEl = button.querySelector("small");
        const keyEl = button.querySelector(".skill-key");
        // 0.11.392：紧凑横屏技能键的文字原来 8px（手机上 <2.1mm）。这里连同「不裁切」一起锁住：
        // 名称/消耗 ≥9px、键号 ≥9px，且文字盒子不能溢出按钮（四字技能名 9px 实测 36px，内宽 34–38）。
        return {
          name: nameEl?.textContent?.trim() || "",
          ...rect(button),
          centerHits: hit(button),
          nameFs: nameEl ? parseFloat(getComputedStyle(nameEl).fontSize) : null,
          costFs: costEl ? parseFloat(getComputedStyle(costEl).fontSize) : null,
          keyFs: keyEl ? parseFloat(getComputedStyle(keyEl).fontSize) : null,
          textOverflow: (nameEl ? nameEl.scrollWidth - nameEl.clientWidth : 0) + (costEl ? costEl.scrollWidth - costEl.clientWidth : 0),
          boxOverflow: button.scrollHeight - button.clientHeight
        };
      }),
      snapshot: window.__ONEKNIFE_E2E__?.snapshot?.() || null,
      // 0.11.44：可见世界不得超出地图，否则画布会出现地图外的纯色空地（#1a2c23）。
      view: window.__ONEKNIFE_E2E__?.modules?.render?.worldView?.() || null,
      voidRun: (() => {
        const ctx = canvas.getContext("2d");
        const y = Math.floor(canvas.height / 2);
        let run = 0;
        let cur = 0;
        for (let x = 0; x < canvas.width; x += 4) {
          const data = ctx.getImageData(x, y, 1, 1).data;
          const isVoid = data[0] === 26 && data[1] === 44 && data[2] === 35;
          cur = isVoid ? cur + 4 : 0;
          if (cur > run) run = cur;
        }
        return run;
      })()
    };
  });
}

function readToast(page) {
  return page.evaluate(() => {
    const node = document.querySelector("#toast");
    if (!node) return null;
    const box = node.getBoundingClientRect();
    const style = getComputedStyle(node);
    return {
      shown: node.classList.contains("show"),
      text: node.textContent.trim(),
      top: Number(box.top.toFixed(1)),
      bottom: Number(box.bottom.toFixed(1)),
      left: Number(box.left.toFixed(1)),
      right: Number(box.right.toFixed(1)),
      width: Number(box.width.toFixed(1)),
      height: Number(box.height.toFixed(1)),
      fontSize: style.fontSize,
      whiteSpace: style.whiteSpace
    };
  });
}

(async () => {
  const browser = await chromium.launch(browserLaunchOptions());
  try {
    for (const viewport of VIEWPORTS) {
      const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height } });
      const page = await context.newPage();
      // 0.11.500：并行跑时新页是后台页 → RAF 被节流，引导条等首帧渲染的东西迟迟不出现
      // （实测 landscape-480x320 报「新档未显示新手引导」，同一视口单跑正常）。进前台再量。
      await page.bringToFront();
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
      await enterGame(page);
      const layout = await readLayout(page);
      const initialToast = await readToast(page);
      const tag = viewport.name;
      const inViewport = (box) =>
        box.left >= -1 && box.top >= -1 && box.right <= layout.viewport.width + 1 && box.bottom <= layout.viewport.height + 1;

      assert.deepEqual(errors, [], `${tag} 页面报错：${errors.join(" | ")}`);
      assert.equal(layout.scrollWidth, layout.viewport.width, `${tag} 页面出现横向溢出：${layout.scrollWidth}`);
      assert.equal(layout.snapshot?.classId, "taoist", `${tag} 未进入游戏`);
      assert.equal(initialToast?.shown, false, `${tag} 首访不应弹与引导条重复的 Toast：${initialToast?.text || ""}`);
      assert.ok(layout.canvas.bufferWidth >= 300, `${tag} canvas 画布缓冲宽度过小：${layout.canvas.bufferWidth}`);
      assert.ok(layout.canvas.height >= 100, `${tag} canvas 高度不足 100：${layout.canvas.height}`);
      // 0.11.44：画布最宽只到地图边界，不能露地图外的纯色竖条（844×390 曾占 20.7%）。
      assert.ok(layout.view, `${tag} 缺少 worldView 探针`);
      assert.ok(
        layout.view.visibleW <= layout.view.mapW + 0.5,
        `${tag} 可见世界宽 ${layout.view.visibleW.toFixed(1)} 超出地图 ${layout.view.mapW}（scale ${layout.view.scale.toFixed(3)}）`
      );
      assert.ok(
        layout.view.visibleH <= layout.view.mapH + 0.5,
        `${tag} 可见世界高 ${layout.view.visibleH.toFixed(1)} 超出地图 ${layout.view.mapH}`
      );
      assert.ok(layout.voidRun <= 12, `${tag} 画布中线上最长空地色竖条 ${layout.voidRun}px（可见世界越界了地图 ${layout.view.mapW}）`);
      assert.ok(layout.canvas.bufferHeight >= 100, `${tag} canvas 画布缓冲高度过小：${layout.canvas.bufferHeight}`);
      assert.ok(layout.canvasWrap.height >= 100, `${tag} canvas-wrap 高度不足 100：${layout.canvasWrap.height}`);
      assert.equal(layout.guide.hidden, false, `${tag} 新档未显示新手引导`);
      assert.equal(layout.guide.text, "移动：WASD / 摇杆，走出营地", `${tag} 横屏引导未用单行短文案`);
      assert.ok(layout.guide.height <= 26, `${tag} 横屏引导条过高：${layout.guide.height}`);
      assert.ok(layout.guide.height / layout.canvas.height <= 0.25, `${tag} 引导条占画布超过 25%`);
      assert.equal(layout.guide.lineRects, 1, `${tag} 引导文案折成多行：${layout.guide.lineRects}`);
      assert.ok(
        layout.guide.textScrollWidth <= layout.guide.textClientWidth + 1,
        `${tag} 引导文案被截断：${layout.guide.textScrollWidth}/${layout.guide.textClientWidth}`
      );
      // 0.11.56：目标卡显示进度后宽度约 203px，放不进引导条右侧；
      // 已下移到引导条下沿，因此改为「横向分离 或 纵向分离」二者其一。
      // 0.11.202：目标卡停靠后在地图栏（引导条上方），「卡在引导条下沿」这一条不再成立；
      // 改判两块矩形是否相交（横向或纵向任一方向无交集即分离）。
      const guideCardX = Math.min(layout.guide.right, layout.objective.right) - Math.max(layout.guide.left, layout.objective.left);
      const guideCardY = Math.min(layout.guide.bottom, layout.objective.bottom) - Math.max(layout.guide.top, layout.objective.top);
      assert.ok(
        guideCardX <= 0 || guideCardY <= 0,
        `${tag} 引导条压住目标卡（引导 ${layout.guide.left}-${layout.guide.right}/${layout.guide.top}-${layout.guide.bottom}，目标 ${layout.objective.left}-${layout.objective.right}/${layout.objective.top}-${layout.objective.bottom}）`
      );
      assert.ok(layout.canvas.bottom <= layout.sidePanel.top + 1, `${tag} canvas 与玩家条重叠`);
      assert.ok(layout.sidePanel.bottom <= layout.actionBar.top + 1, `${tag} 玩家条与动作条重叠`);
      assert.ok(layout.actionBar.height <= 76, `${tag} 动作条未压成单行：${layout.actionBar.height}`);
      assert.ok(layout.actionBar.bottom === layout.viewport.height, `${tag} 动作条未贴底`);
      assert.ok(layout.topbar.bottom <= layout.layout.top + 1, `${tag} 顶栏与主布局重叠`);
      assert.ok(inViewport(layout.canvas), `${tag} canvas 超出视口：${JSON.stringify(layout.canvas)}`);
      assert.ok(inViewport(layout.joystick) && layout.joystick.centerHits, `${tag} 摇杆不可点`);
      assert.ok(inViewport(layout.normalAttack) && layout.normalAttack.centerHits, `${tag} 普攻不可点`);
      // 0.11.393：普攻键文案 9px、单行、不裁字（此前 8px + 折两行，手机上读不清）。
      assert.ok(layout.normalAttack.nameFs >= 9, `${tag} 普攻名称 ${layout.normalAttack.nameFs}px < 9px`);
      assert.ok(layout.normalAttack.descFs >= 9, `${tag} 普攻「100% 攻击」 ${layout.normalAttack.descFs}px < 9px`);
      assert.equal(layout.normalAttack.descLines, 1, `${tag} 普攻「100% 攻击」折成 ${layout.normalAttack.descLines} 行`);
      assert.ok(layout.normalAttack.descOverflow <= 1, `${tag} 普攻文案被裁 ${layout.normalAttack.descOverflow}px`);
      assert.ok(layout.normalAttack.boxOverflow <= 1, `${tag} 普攻内容溢出按钮 ${layout.normalAttack.boxOverflow}px`);
      if (layout.targetBlock) {
        const tb = layout.targetBlock;
        assert.ok(tb.eyebrowFs === null || tb.eyebrowFs >= 9, `${tag} 目标块眉标 ${tb.eyebrowFs}px < 9px`);
        assert.ok(tb.nameFs >= 11, `${tag} 目标名 ${tb.nameFs}px < 11px`);
        assert.ok(tb.hintFs >= 9.5, `${tag} 目标提示 ${tb.hintFs}px < 9.5px`);
        assert.ok(tb.boxOverflow <= 1, `${tag} 目标块纵向被裁 ${tb.boxOverflow}px`);
        assert.ok(tb.hintOverflow <= 1, `${tag} 目标提示横向被裁 ${tb.hintOverflow}px`);
      }
      assert.ok(inViewport(layout.potion) && layout.potion.centerHits, `${tag} 药水不可点`);
      // 0.11.57：顶栏每个按钮的右缘内 2px 必须命中自己（不能压到右邻居）。
      for (const button of layout.topButtons) {
        assert.ok(button.width >= 44, `${tag} 顶栏 ${button.id} 宽 ${button.width}px，低于 44px 触摸下限`);
        assert.equal(button.centerHit, button.id, `${tag} 顶栏 ${button.id} 中心命中 ${button.centerHit}`);
        assert.equal(button.rightHit, button.id, `${tag} 顶栏 ${button.id} 右缘命中 ${button.rightHit}（压到邻居）`);
      }
      // 0.11.56：目标块在 ≤560 宽被隐藏，目标卡必须带进度，且不能与首访引导条叠字。
      if (viewport.width <= 560) {
        if (layout.objectiveDocked) {
          // 0.11.202：停靠后长文案让位给地图栏，进度必须由 checks 行承担（否则信息被搬没了）。
          assert.ok(layout.objectiveChecks.shown, `${tag} 停靠后目标卡未显示进度行`);
          assert.ok(/\d+\s*\/\s*\d+/.test(layout.objectiveChecks.text), `${tag} 停靠后进度行缺「x/y」数字：${layout.objectiveChecks.text}`);
          assert.ok(
            layout.objective.bottom <= layout.guide.top + 1,
            `${tag} 目标卡与引导条重叠（目标卡 bottom ${layout.objective.bottom} > 引导条 top ${layout.guide.top}）`
          );
        } else {
          assert.ok(layout.objectiveText.shown, `${tag} 目标卡未显示进度文案`);
          assert.ok(/当前/.test(layout.objectiveText.text), `${tag} 目标卡进度缺「当前」：${layout.objectiveText.text}`);
          assert.ok(
            layout.objective.top >= layout.guide.bottom - 1,
            `${tag} 目标卡与引导条重叠（目标卡 top ${layout.objective.top} < 引导条 bottom ${layout.guide.bottom}）`
          );
        }
      }
      // 0.11.53：药水按钮内容不得比按钮内宽更宽（否则最右数量被裁）。
      assert.ok(
        layout.potion.scrollWidth <= layout.potion.clientWidth,
        `${tag} 药水按钮内容溢出 ${layout.potion.scrollWidth - layout.potion.clientWidth}px（scrollWidth ${layout.potion.scrollWidth} > clientWidth ${layout.potion.clientWidth}）`
      );
      assert.ok(layout.skills.length >= 4, `${tag} 技能按钮不足 4 个`);
      for (const skill of layout.skills) {
        assert.ok(inViewport(skill), `${tag} 技能 ${skill.name} 超出视口：${JSON.stringify(skill)}`);
        assert.ok(skill.centerHits, `${tag} 技能 ${skill.name} 中心被遮挡`);
        assert.ok(skill.width >= 36 && skill.height >= 46, `${tag} 技能 ${skill.name} 过小`);
        // 0.11.392：紧凑横屏文字下限 9px（原 8px），且不能靠裁切「凑」得下。
        assert.ok(skill.nameFs >= 9, `${tag} 技能 ${skill.name} 名称 ${skill.nameFs}px < 9px`);
        assert.ok(skill.costFs >= 9, `${tag} 技能 ${skill.name} 法力消耗 ${skill.costFs}px < 9px`);
        assert.ok(skill.keyFs >= 9, `${tag} 技能 ${skill.name} 键号 ${skill.keyFs}px < 9px`);
        assert.ok(skill.textOverflow <= 1, `${tag} 技能 ${skill.name} 文字被裁 ${skill.textOverflow}px`);
        assert.ok(skill.boxOverflow <= 1, `${tag} 技能 ${skill.name} 内容溢出按钮 ${skill.boxOverflow}px`);
      }
      // 0.11.37：普通 Toast 必须落在顶栏与玩家条之间，不能再压 58px 玩家状态条。
      await page.click("#potionBtn");
      await page.waitForFunction(() => document.querySelector("#toast")?.classList.contains("show"), { timeout: 3000 });
      await page.waitForTimeout(300);
      const toast = await readToast(page);
      assert.equal(toast?.shown, true, `${tag} 普通 Toast 未出现`);
      assert.equal(toast?.text, "生命值已满", `${tag} 普通 Toast 文案异常：${toast?.text || ""}`);
      assert.ok(toast.top >= layout.topbar.bottom - 1, `${tag} Toast 压住顶栏：top ${toast.top}`);
      assert.ok(toast.bottom <= layout.sidePanel.top - 2, `${tag} Toast 压住玩家条：${toast.bottom}/${layout.sidePanel.top}`);
      assert.ok(toast.height <= 24, `${tag} 横屏 Toast 过高：${toast.height}`);
      assert.ok(toast.right <= layout.viewport.width - 7, `${tag} Toast 超出右边界：${toast.right}`);
      assert.equal(toast.whiteSpace, "nowrap", `${tag} 横屏 Toast 未用单行`);
      console.log(
        `${tag}: OK`,
        JSON.stringify({
          canvas: `${layout.canvas.width}x${layout.canvas.height}`,
          world: `${Math.round(layout.view.visibleW)}/${layout.view.mapW} scale ${layout.view.scale.toFixed(3)} void ${layout.voidRun}px`,
          guide: `${layout.guide.width}x${layout.guide.height}`,
          sidePanel: layout.sidePanel.height,
          actionBar: layout.actionBar.height,
          toast: `${toast.width}x${toast.height}@${toast.top}`,
          skills: layout.skills.map((skill) => `${skill.name}:${skill.width}x${skill.height}`)
        })
      );
      await context.close();
    }
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
