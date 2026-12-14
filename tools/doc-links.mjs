// Markdown 本地链接与锚点检查的纯函数实现。
// 只做文件系统与标题锚点校验，不访问网络：外部分享链接会自然过期，不能作为 CI 门禁。
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, extname, join, normalize, resolve, sep } from "node:path";

const EXTERNAL_SCHEMES = /^(?:https?:|mailto:|tel:|data:|javascript:|ftp:|obsidian:)/i;
const CODE_FENCE = /(```|~~~)[\s\S]*?\1/g;
const HTML_COMMENT = /<!--[\s\S]*?-->/g;
const INLINE_CODE = /(`+)([\s\S]*?)\1/g;

// 把代码块、HTML 注释、行内代码替换成等长空格，保留换行以便定位行号。
// 这样代码示例里的 [x](missing.md) 不会被误判为文档链接。
export function maskMarkdown(text) {
  const blank = (value) => value.replace(/[^\n]/g, " ");
  let masked = text.replace(CODE_FENCE, blank).replace(HTML_COMMENT, blank);
  masked = masked.replace(INLINE_CODE, (whole, ticks, body) => ticks + blank(body) + ticks);
  return masked;
}

// 去掉标题里的行内 Markdown 标记，得到用于 slug 的纯文本。
export function stripInlineMarkdown(text) {
  return text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/[*~]/g, "")
    .trim();
}

// 按 GitHub 常见规则生成标题锚点：小写、去标点、空格转连字符，保留中英文与数字。
export function slugifyHeading(text) {
  return stripInlineMarkdown(text)
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .trim()
    .replace(/\s+/g, "-");
}

// 收集一个 Markdown 文件里所有可用锚点：ATX 标题、重复标题后缀、HTML id/name、{#custom}。
export function collectAnchors(text) {
  const masked = maskMarkdown(text);
  const maskedLines = masked.split("\n");
  const rawLines = text.split("\n");
  const anchors = new Set();
  const seen = new Map();

  for (let i = 0; i < maskedLines.length; i += 1) {
    const line = maskedLines[i];
    const heading = line.match(/^ {0,3}(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (heading) {
      let title = rawLines[i].replace(/^ {0,3}#{1,6}\s+/, "").replace(/\s*#*\s*$/, "");
      const custom = title.match(/\s*\{#([^}]+)\}\s*$/);
      if (custom) {
        anchors.add(custom[1]);
        title = title.slice(0, custom.index).trim();
      }
      const base = slugifyHeading(title);
      if (base) {
        const count = seen.get(base) ?? 0;
        anchors.add(count === 0 ? base : `${base}-${count}`);
        seen.set(base, count + 1);
      }
    }

    // 支持 <a name="x"></a>、<h2 id="x"> 这类手写锚点。
    for (const match of line.matchAll(/\b(?:id|name)\s*=\s*["']([^"']+)["']/gi)) {
      anchors.add(match[1]);
    }
  }

  return anchors;
}

function decodeTarget(target) {
  try {
    return decodeURIComponent(target);
  } catch {
    return target;
  }
}

// 从 mask 后的文本提取行内链接和引用定义；返回行号、原始目标和是否引用定义。
export function extractLinks(masked, raw) {
  const links = [];
  const inline = /!?\[[^\]]*\]\(\s*(?:<([^>\n]+)>|([^)\s]+))(?:\s+["'][^"']*["'])?\s*\)/g;
  for (const match of masked.matchAll(inline)) {
    const target = (match[1] ?? match[2] ?? "").trim();
    if (!target) continue;
    const line = masked.slice(0, match.index).split("\n").length;
    links.push({ target, line, kind: "inline" });
  }

  const definitions = /^ {0,3}\[[^\]]+\]:\s*(?:<([^>\n]+)>|(\S+))/gm;
  for (const match of masked.matchAll(definitions)) {
    const target = (match[1] ?? match[2] ?? "").trim();
    if (!target) continue;
    const line = masked.slice(0, match.index).split("\n").length;
    links.push({ target, line, kind: "definition" });
  }
  return links;
}

function isExternal(target) {
  return EXTERNAL_SCHEMES.test(target);
}

// 校验一个文件；root 为仓库根，relPath 为 POSIX 相对路径，anchorsCache 用于跨文件复用。
export function checkMarkdown(root, relPath, anchorsCache = new Map(), isIgnored = () => false) {
  const absolute = join(root, ...relPath.split("/"));
  const raw = readFileSync(absolute, "utf8");
  const masked = maskMarkdown(raw);
  const links = extractLinks(masked, raw);
  const getAnchors = (path) => {
    const key = path.split(sep).join("/");
    if (!anchorsCache.has(key)) {
      const full = join(root, ...key.split("/"));
      anchorsCache.set(key, collectAnchors(readFileSync(full, "utf8")));
    }
    return anchorsCache.get(key);
  };

  const errors = [];
  let local = 0;
  let external = 0;
  let anchorsChecked = 0;
  let ignored = 0;

  for (const link of links) {
    const target = link.target;
    if (isExternal(target)) {
      external += 1;
      continue;
    }
    if (target.startsWith("//")) {
      external += 1;
      continue;
    }

    const decoded = decodeTarget(target);
    const hashIndex = decoded.indexOf("#");
    const fragment = hashIndex >= 0 ? decoded.slice(hashIndex + 1) : "";
    let pathPart = hashIndex >= 0 ? decoded.slice(0, hashIndex) : decoded;
    const queryIndex = pathPart.indexOf("?");
    if (queryIndex >= 0) pathPart = pathPart.slice(0, queryIndex);

    if (!pathPart && fragment) {
      local += 1;
      anchorsChecked += 1;
      if (fragment.startsWith("L") && /^L\d+$/.test(fragment)) continue;
      if (!getAnchors(relPath).has(fragment)) {
        errors.push({ file: relPath, line: link.line, target, reason: `锚点不存在 #${fragment}` });
      }
      continue;
    }
    if (!pathPart) continue;

    local += 1;

    // 明确拦截开发机绝对路径，避免把 /Users/... 当成站点根路径。
    if (/^[A-Za-z]:[\\/]/.test(pathPart) || /^\/(?:Users|home|Volumes|private|var|tmp)\//.test(pathPart)) {
      errors.push({ file: relPath, line: link.line, target, reason: "不允许开发机绝对路径" });
      continue;
    }
    if (pathPart.startsWith("/")) {
      errors.push({ file: relPath, line: link.line, target, reason: "不允许以 / 开头的绝对路径" });
      continue;
    }
    if (pathPart.includes("${") || pathPart.includes("{{")) {
      // 模板占位符不是可解析路径，留给生成脚本处理。
      continue;
    }

    const targetPath = normalize(join(dirname(relPath), pathPart.replace(/\\/g, "/")));
    if (targetPath === ".." || targetPath.startsWith(`..${sep}`) || targetPath.startsWith("../")) {
      errors.push({ file: relPath, line: link.line, target, reason: "相对路径越出仓库" });
      continue;
    }

    const full = resolve(root, targetPath);
    if (!existsSync(full)) {
      if (isIgnored(targetPath.replace(/\\/g, "/"))) {
        // 本地证据（如 saves/ 下截图）被 .gitignore 排除，干净 clone/CI 里不存在，不算死链。
        ignored += 1;
        continue;
      }
      errors.push({ file: relPath, line: link.line, target, reason: "目标文件不存在" });
      continue;
    }

    if (fragment && extname(targetPath).toLowerCase() === ".md") {
      anchorsChecked += 1;
      if (statSync(full).isDirectory()) continue;
      if (!getAnchors(targetPath.replace(/\\/g, "/")).has(fragment)) {
        errors.push({ file: relPath, line: link.line, target, reason: `锚点不存在 #${fragment}` });
      }
    }
  }

  return { file: relPath, links: links.length, local, external, anchorsChecked, ignored, errors };
}
