// 统一的浏览器启动参数：默认驱动本机系统 Chrome，避免额外下载 Playwright 浏览器。
// 通过环境变量覆盖：
//   ONEKNIFE_CHANNEL=chrome     使用系统 Chrome（默认，找不到时会自动回落到常见 chromium 路径）
//   ONEKNIFE_CHANNEL=chromium   使用 Playwright 自带 chromium（CI 需先执行 npx playwright install chromium）
//   ONEKNIFE_CHANNEL=msedge     使用系统 Edge 等其他已安装浏览器
//   ONEKNIFE_CHROMIUM_PATH=/usr/bin/chromium  直接指定浏览器可执行文件（容器/CI 无 Google Chrome 时用）
//   ONEKNIFE_CAPTURE_ARTIFACTS=1               CI 失败现场采集开关（关闭时无额外开销）
const { existsSync } = require("node:fs");
const { installFailureCapture } = require("./failure-artifacts.cjs");

// 0.11.229：云主机没有 /opt/google/chrome/chrome，`channel: "chrome"` 会直接抛
// "Chromium distribution 'chrome' is not found"，看上去像 UI 红了。这里先探测系统 Chrome，
// 找不到再按顺序回落到常见 chromium 可执行文件，免得每轮手写 ONEKNIFE_CHROMIUM_PATH。
const SYSTEM_CHROME = "/opt/google/chrome/chrome";
const CHROMIUM_FALLBACKS = ["/usr/local/bin/chromium", "/usr/bin/chromium", "/usr/bin/chromium-browser"];

function detectExecutablePath() {
  if (existsSync(SYSTEM_CHROME)) return null; // 系统 Chrome 在，交给 channel 处理
  return CHROMIUM_FALLBACKS.find((candidate) => existsSync(candidate)) || null;
}

function browserLaunchOptions() {
  const channel = process.env.ONEKNIFE_CHANNEL ?? "chrome";
  // 显式指定的路径优先；否则在「默认 chrome / 其它 channel」时做一次探测回落。
  const executablePath = process.env.ONEKNIFE_CHROMIUM_PATH || (channel !== "chromium" ? detectExecutablePath() : null);
  const options = { headless: true };
  if (executablePath) {
    // 容器内以 root 运行必须关沙箱；/dev/shm 常常只有 64MB，必须禁用共享内存。
    options.executablePath = executablePath;
    options.args = ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"];
  } else if (channel && channel !== "chromium") {
    options.channel = channel;
  }
  return options;
}

installFailureCapture();

module.exports = { browserLaunchOptions };
