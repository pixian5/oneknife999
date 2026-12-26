// 0.11.349：腾讯云备用通道脚本的「能自己跑通」契约。
// 背景：0.11.348 实发时 Instabox 冷却，改手工走腾讯云 IP 通道，暴露脚本三处坑：
//   ① 远端 www 目录不存在时裸 mkdir 被拒（全新机器 Permission denied）；
//   ② nginx 站点配置靠手工抄，换机器就得重来；
//   ③ 域名不在本机（xbz.app 整域解析走了）时，公网 200 / 301 / 证书三段必然判失败。
// 这些坑都是「脚本没被当代码看」导致的，所以这里用静态契约 + bash -n 把它们钉住。
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const ROOT = path.resolve(import.meta.dirname, "..", "..");
const SCRIPT = path.join(ROOT, "tools", "deploy-tencent.sh");
const src = fs.readFileSync(SCRIPT, "utf8");

test("腾讯云脚本：语法合法（bash -n）", () => {
  // 语法错的 shell 脚本只会在远端跑到一半才炸，必须前置拦
  execFileSync("bash", ["-n", SCRIPT], { stdio: "pipe" });
});

test("腾讯云脚本：远端站点目录用 install -d 建，且交回部署用户", () => {
  // 0.11.348 的裸 mkdir 在全新机器上直接 Permission denied，把部署卡在 rsync 之前
  assert.match(src, /sudo -n install -d -m 755 -o \$USER_NAME -g \$USER_NAME \$REMOTE_WWW/);
});

test("腾讯云脚本：nginx 站点自动安装且幂等（install + ln -sf + nginx -t + reload）", () => {
  for (const frag of [
    "sites-available/$SITE_CONF",
    "ln -sf /etc/nginx/sites-available/$SITE_CONF",
    "sudo -n nginx -t",
    "sudo -n systemctl reload nginx"
  ]) {
    assert.ok(src.includes(frag), `站点安装缺少片段：${frag}`);
  }
  // 站点里必须带 /healthz 探针（脚本判定依赖它）与 gzip_static（吃 .br/.gz 预压缩）
  assert.match(src, /location = \/healthz/);
  assert.match(src, /gzip_static on;/);
});

test("腾讯云脚本：--ip-only 只跳过域名与证书，公网 200 + VERSION 仍要判", () => {
  // 用行首锚定的写法找判定分支：脚本前面还有 `elif [ "$IP_ONLY" = 1 ]; then` 的地址选择
  const idx = src.lastIndexOf('\nif [ "$IP_ONLY" = 1 ]; then');
  assert.ok(idx > 0, "缺少 --ip-only 分支");
  // 该判定是 if/else/fi 结构：只取 if 分支本身，别把 else 里的域名/证书判定算进来
  const stops = [src.indexOf("\nelse\n", idx), src.indexOf("\nfi\n", idx)].filter((v) => v > 0);
  const branch = src.slice(idx, Math.min(...stops));
  assert.doesNotMatch(branch, /letsencrypt|certbot|RED=/, "ip-only 分支不应再查证书与 301");
  // 但公网可读与版本一致必须在分支之前就判掉
  const before = src.slice(0, idx);
  assert.match(before, /公网 \$BASE_URL 返回 \$PUB/);
  assert.match(before, /公网 \$BASE_URL\/VERSION/);
});

test("腾讯云脚本：本机自检带 Host 头（否则落到 default_server 拿到别人的站点）", () => {
  assert.match(src, /LOCAL_CURL="-H 'Host: \$SERVER_NAME'"/);
  // 数字 IP 上 curl 的 --resolve 会被忽略，这条错误不能再被写回来（注释里提到它是允许的）
  const codeLines = src.split("\n").filter((line) => !line.trimStart().startsWith("#"));
  assert.ok(
    codeLines.every((line) => !line.includes("--resolve")),
    "不要用 --resolve 钉 IP 字面量，curl 会忽略它"
  );
});

test("腾讯云脚本：默认通道不变（域名 + HTTPS），IP 通道需显式开启", () => {
  // 主通道仍是 Instabox；本脚本的默认对外地址必须还是域名，避免有人顺手把默认改成 IP
  assert.match(src, /BASE_URL="https:\/\/tx\.xbz\.app"/);
  assert.match(src, /IP_ONLY="\$\{YIDAO_IP_ONLY:-0\}"/);
});
