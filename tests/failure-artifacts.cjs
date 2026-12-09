// UI 回归失败现场采集（CI 专用，ONEKNIFE_CAPTURE_ARTIFACTS=1 时启用）：
// 不侵入各用例的断言逻辑，在浏览器关闭前统一落盘：
//   page-*/screenshot.png  失败时的整页截图
//   page-*/console.log     页面 console 全量日志
//   page-*/pageerror.log   pageerror 消息与堆栈
//   manifest.json          run id、用例名、页面 URL 与文件索引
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
  const pages = new Set();
  let captured = false;

  function attachPage(page) {
    if (pages.has(page)) return;
    pages.add(page);
    page.__oneknifeConsole = [];
    page.__oneknifePageErrors = [];

    page.on("console", (message) => {
      page.__oneknifeConsole.push({
        at: new Date().toISOString(),
        type: message.type(),
        text: message.text(),
        location: typeof message.location === "function" ? message.location() : null
      });
    });
    page.on("pageerror", (error) => {
      page.__oneknifePageErrors.push({
        at: new Date().toISOString(),
        message: error && error.message ? error.message : String(error),
        stack: error && error.stack ? error.stack : ""
      });
    });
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

    const runId = process.env.GITHUB_RUN_ID || "local";
    const testName = process.env.ONEKNIFE_TEST_NAME || path.basename(process.argv[1] || "ui-test", ".cjs");
    const artifactDir = path.resolve(
      process.env.ONEKNIFE_ARTIFACT_DIR || path.join(__dirname, "..", ".test-artifacts", "ui", `${runId}-${safeName(testName)}`)
    );
    fs.mkdirSync(artifactDir, { recursive: true });

    const manifest = {
      runId,
      testName,
      capturedAt: new Date().toISOString(),
      artifactDir,
      pages: []
    };

    let index = 0;
    for (const page of pages) {
      if (page.isClosed()) continue;
      index += 1;
      const pageDir = path.join(artifactDir, `page-${index}`);
      fs.mkdirSync(pageDir, { recursive: true });

      const consoleLines = (page.__oneknifeConsole || []).map((entry) => {
        const location = entry.location ? ` (${entry.location.url || ""}:${entry.location.lineNumber || 0})` : "";
        return `${entry.at} [${entry.type}] ${entry.text}${location}`;
      });
      const errorLines = (page.__oneknifePageErrors || []).map((entry) => `${entry.at} ${entry.message}\n${entry.stack}`.trim());
      fs.writeFileSync(path.join(pageDir, "console.log"), `${consoleLines.join("\n")}\n`);
      fs.writeFileSync(path.join(pageDir, "pageerror.log"), `${errorLines.join("\n\n")}\n`);

      let screenshot = null;
      try {
        screenshot = path.join(pageDir, "screenshot.png");
        await page.screenshot({ path: screenshot, fullPage: true, timeout: 5000 });
      } catch (error) {
        screenshot = null;
        fs.writeFileSync(path.join(pageDir, "screenshot-error.log"), `${error && error.message ? error.message : String(error)}\n`);
      }

      let url = "";
      try {
        url = page.url();
      } catch {
        // 页面在截图期间关闭时 url() 可能抛错；manifest 仍保留已采到的日志文件。
      }
      manifest.pages.push({
        index,
        url,
        screenshot,
        consoleLines: consoleLines.length,
        pageErrors: errorLines.length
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
