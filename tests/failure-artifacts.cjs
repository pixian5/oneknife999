// UI 回归失败现场采集（CI / 本地排查用，ONEKNIFE_CAPTURE_ARTIFACTS=1 时启用）：
// 不侵入各用例的断言逻辑，落盘：
//   page-*/screenshot.png  失败时的整页截图（浏览器关闭时采）
//   page-*/console.log     页面 console 全量日志（逐条追加，见下）
//   page-*/pageerror.log   pageerror 消息与堆栈（逐条追加）
//   manifest.json          run id、用例名、页面 URL 与文件索引
// 0.11.30：console/pageerror 改为事件到达即同步追加。原实现攒在内存、等 browser.close()
// 才写盘，而多数用例的 .catch 是 process.exit(1)——浏览器根本没关，现场一条不剩。
// 截图仍只能在 close 时采（需要异步），日志则保证随进程退出也已在磁盘上。
const fs = require("node:fs");
const path = require("node:path");

let installed = false;

function safeName(value) {
  return String(value || "ui-test").replace(/[^a-zA-Z0-9._-]+/g, "-");
}

function installFailureCapture() {
  if (process.env.ONEKNIFE_CAPTURE_ARTIFACTS !== "1" || installed) return;
  installed = true;

  const { chromium } = require("playwright");
  const originalLaunch = chromium.launch.bind(chromium);

  chromium.launch = async (...args) => {
    const browser = await originalLaunch(...args);
    instrumentBrowser(browser);
    return browser;
  };
}

function instrumentBrowser(browser) {
  const runId = process.env.GITHUB_RUN_ID || "local";
  const testName = process.env.ONEKNIFE_TEST_NAME || path.basename(process.argv[1] || "ui-test", ".cjs");
  const artifactDir = path.resolve(
    process.env.ONEKNIFE_ARTIFACT_DIR || path.join(__dirname, "..", ".test-artifacts", "ui", `${runId}-${safeName(testName)}`)
  );
  const pages = new Map(); // page -> page 序号，必须在事件到达时就固定，否则 manifest 对不上
  let captured = false;

  function pageDirFor(page) {
    let index = pages.get(page);
    if (!index) {
      index = pages.size + 1;
      pages.set(page, index);
    }
    const dir = path.join(artifactDir, `page-${index}`);
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  // 采集自身绝不能抛错打断用例：磁盘满、目录被删都只丢现场。
  function appendLine(page, file, line) {
    try {
      fs.appendFileSync(path.join(pageDirFor(page), file), `${line}\n`);
    } catch {
      // 忽略
    }
  }

  function attachPage(page) {
    if (pages.has(page)) return;
    pageDirFor(page);
    page.__oneknifeConsole = [];
    page.__oneknifePageErrors = [];

    // 用例自己 page.close() 时也要先留一张图（截图函数在下方提升声明）。
    const originalPageClose = page.close.bind(page);
    page.close = async (...closeArgs) => {
      await shoot(page);
      return originalPageClose(...closeArgs);
    };

    page.on("console", (message) => {
      const entry = {
        at: new Date().toISOString(),
        type: message.type(),
        text: message.text(),
        location: typeof message.location === "function" ? message.location() : null
      };
      page.__oneknifeConsole.push(entry);
      const location = entry.location ? ` (${entry.location.url || ""}:${entry.location.lineNumber || 0})` : "";
      appendLine(page, "console.log", `${entry.at} [${entry.type}] ${entry.text}${location}`);
    });
    page.on("pageerror", (error) => {
      const entry = {
        at: new Date().toISOString(),
        message: error && error.message ? error.message : String(error),
        stack: error && error.stack ? error.stack : ""
      };
      page.__oneknifePageErrors.push(entry);
      appendLine(page, "pageerror.log", `${entry.at} ${entry.message}\n${entry.stack}`.trim());
    });
  }

  // 截图只能异步、必须在页面还活着时做。多数用例把 context.close() 写在 finally，
  // 断言一抛就先把页面关了——所以要在 page.close()/context.close() 之前抢先截一张。
  async function shoot(page) {
    if (!page || page.isClosed() || page.__oneknifeShot) return;
    page.__oneknifeShot = true;
    try {
      await page.screenshot({ path: path.join(pageDirFor(page), "screenshot.png"), fullPage: true, timeout: 5000 });
    } catch (error) {
      try {
        fs.writeFileSync(
          path.join(pageDirFor(page), "screenshot-error.log"),
          `${error && error.message ? error.message : String(error)}\n`
        );
      } catch {
        // 忽略
      }
    }
  }

  async function shootAll() {
    for (const page of pages.keys()) {
      if (!page.isClosed()) await shoot(page);
    }
  }

  const originalNewContext = browser.newContext.bind(browser);
  browser.newContext = async (...args) => {
    const context = await originalNewContext(...args);
    const originalNewPage = context.newPage.bind(context);
    context.newPage = async (...pageArgs) => {
      const page = await originalNewPage(...pageArgs);
      attachPage(page);
      return page;
    };
    const originalContextClose = context.close.bind(context);
    context.close = async (...closeArgs) => {
      await shootAll();
      return originalContextClose(...closeArgs);
    };
    return context;
  };

  const originalNewPage = browser.newPage.bind(browser);
  browser.newPage = async (...args) => {
    const page = await originalNewPage(...args);
    attachPage(page);
    return page;
  };

  async function capture() {
    if (captured) return;
    captured = true;

    const manifest = {
      runId,
      testName,
      capturedAt: new Date().toISOString(),
      artifactDir,
      pages: []
    };

    for (const [page, index] of pages) {
      const pageDir = pageDirFor(page);
      // 日志已随事件写盘，这里只补空文件保证 CI 目录结构稳定。
      for (const file of ["console.log", "pageerror.log"]) {
        const filePath = path.join(pageDir, file);
        if (!fs.existsSync(filePath)) fs.writeFileSync(filePath, "");
      }

      const closed = page.isClosed();
      if (!closed) await shoot(page);
      const shotPath = path.join(pageDir, "screenshot.png");
      const screenshot = closed || !fs.existsSync(shotPath) ? null : shotPath;

      let url = "";
      try {
        url = page.url();
      } catch {
        // 页面在截图期间关闭时 url() 可能抛错；manifest 仍保留已采到的日志文件。
      }
      manifest.pages.push({
        index,
        url,
        closed,
        screenshot,
        consoleLines: (page.__oneknifeConsole || []).length,
        pageErrors: (page.__oneknifePageErrors || []).length
      });
    }

    fs.writeFileSync(path.join(artifactDir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
    console.log(`[failure-artifacts] ${testName} -> ${artifactDir}（${manifest.pages.length} 页）`);
  }

  const originalClose = browser.close.bind(browser);
  browser.close = async (...args) => {
    try {
      await capture();
    } catch (error) {
      console.error(`[failure-artifacts] 采集失败：${error && error.message ? error.message : String(error)}`);
    }
    return originalClose(...args);
  };
}

module.exports = { installFailureCapture };
