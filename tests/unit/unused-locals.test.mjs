// 0.11.111：死局部变量/函数守卫。
// 背景：源码只做清理不做类型检查，函数内声明的变量、函数名若从未被读取，
// 既增加阅读噪音，也可能把「本来想用、忘了接线」的 bug 藏起来。
// 0.11.110 的无用导出守卫只看跨文件的 export；这里用 AST 作用域分析补齐文件内部。
// 规则：game/src 下任意作用域内的 function/const/let/var/class 声明至少被引用一次
// （参数、导入分别由现有规则/其他守卫处理；export 出去的直接跳过，外部引用由导出守卫管）。
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { test } from "node:test";
import { parse } from "acorn";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const SRC = path.join(ROOT, "game", "src");

function sourceFiles(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) sourceFiles(full, out);
    else if (entry.name.endsWith(".js")) out.push(full);
  }
  return out;
}

// 返回文件中「声明后从未被引用」的本地声明：{ name, kind, line }。
function findUnusedLocals(code) {
  const ast = parse(code, { ecmaVersion: "latest", sourceType: "module", locations: true });
  const scopeOf = new WeakMap(); // 建作用域的 AST 节点 -> 作用域
  const declOf = new WeakMap(); // 绑定标识符节点 -> 声明记录
  const program = { parent: null, type: "module", decls: new Map() };
  scopeOf.set(ast, program);

  const newScope = (node, type, parent) => {
    const scope = { parent, type, decls: new Map() };
    scopeOf.set(node, scope);
    return scope;
  };
  const functionScope = (scope) => {
    let current = scope;
    while (current && current.type !== "function" && current.type !== "module") current = current.parent;
    return current;
  };
  const declare = (scope, name, rec) => {
    if (!scope.decls.has(name)) scope.decls.set(name, rec);
    rec.scope = scope;
  };
  const declarePattern = (id, scope, kind) => {
    if (!id) return;
    if (id.type === "Identifier") {
      const rec = { name: id.name, kind, line: id.loc.start.line, node: id, refs: 0 };
      declare(scope, rec.name, rec);
      declOf.set(id, rec);
    } else if (id.type === "AssignmentPattern") declarePattern(id.left, scope, kind);
    else if (id.type === "RestElement") declarePattern(id.argument, scope, kind);
    else if (id.type === "ObjectPattern") {
      for (const prop of id.properties) declarePattern(prop.type === "RestElement" ? prop.argument : prop.value, scope, kind);
    } else if (id.type === "ArrayPattern") {
      for (const element of id.elements) declarePattern(element, scope, kind);
    }
  };

  // 第一遍：按词法作用域登记声明，并给每个建作用域的节点挂上 scope。
  const walkDeclarations = (node, scope, ctx) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const item of node) walkDeclarations(item, scope, ctx);
      return;
    }
    if (!node.type) return;
    switch (node.type) {
      case "Program":
        for (const statement of node.body) walkDeclarations(statement, program, "top");
        return;
      case "ImportDeclaration":
        return;
      case "ExportNamedDeclaration":
        if (node.declaration) walkDeclarations(node.declaration, scope, "exported");
        return;
      case "ExportDefaultDeclaration":
        walkDeclarations(node.declaration, scope, "exported");
        return;
      case "FunctionDeclaration": {
        if (node.id && ctx !== "exported") {
          const target = ctx === "top" ? functionScope(scope) : scope;
          const rec = { name: node.id.name, kind: "function", line: node.loc.start.line, node, refs: 0 };
          declare(target, rec.name, rec);
          declOf.set(node.id, rec);
        }
        const own = newScope(node, "function", scope);
        for (const param of node.params) declarePattern(param, own, "param");
        walkDeclarations(node.body, own, "fnbody");
        return;
      }
      case "FunctionExpression":
      case "ArrowFunctionExpression": {
        const own = newScope(node, "function", scope);
        if (node.id) {
          const rec = { name: node.id.name, kind: "function-expression", line: node.loc.start.line, node, refs: 0 };
          declare(own, rec.name, rec);
          declOf.set(node.id, rec);
        }
        for (const param of node.params) declarePattern(param, own, "param");
        walkDeclarations(node.body, own, "fnbody");
        return;
      }
      case "BlockStatement": {
        const own = newScope(node, "block", scope);
        for (const statement of node.body) walkDeclarations(statement, own, ctx);
        return;
      }
      case "ForStatement": {
        const own = newScope(node, "block", scope);
        walkDeclarations(node.init, own, ctx);
        walkDeclarations(node.test, own, ctx);
        walkDeclarations(node.update, own, ctx);
        walkDeclarations(node.body, own, ctx);
        return;
      }
      case "ForOfStatement":
      case "ForInStatement": {
        const own = newScope(node, "block", scope);
        walkDeclarations(node.left, own, ctx);
        walkDeclarations(node.right, own, ctx);
        walkDeclarations(node.body, own, ctx);
        return;
      }
      case "CatchClause": {
        const own = newScope(node, "block", scope);
        if (node.param) declarePattern(node.param, own, "param");
        walkDeclarations(node.body, own, ctx);
        return;
      }
      case "SwitchStatement": {
        walkDeclarations(node.discriminant, scope, ctx);
        const own = newScope(node, "block", scope);
        for (const branch of node.cases) {
          walkDeclarations(branch.test, own, ctx);
          for (const statement of branch.consequent) walkDeclarations(statement, own, ctx);
        }
        return;
      }
      case "VariableDeclaration": {
        const target = node.kind === "var" ? functionScope(scope) : scope;
        for (const declarator of node.declarations) {
          if (ctx !== "exported") declarePattern(declarator.id, target, node.kind);
          walkDeclarations(declarator.init, scope, ctx);
        }
        return;
      }
      case "ClassDeclaration": {
        if (node.id && ctx !== "exported") {
          const rec = { name: node.id.name, kind: "class", line: node.loc.start.line, node, refs: 0 };
          declare(scope, rec.name, rec);
          declOf.set(node.id, rec);
        }
        walkDeclarations(node.superClass, scope, ctx);
        walkDeclarations(node.body, scope, ctx);
        return;
      }
      default:
        break;
    }
    for (const key of Object.keys(node)) {
      if (key === "loc" || key === "start" || key === "end" || key === "type") continue;
      const value = node[key];
      if (value && typeof value === "object") walkDeclarations(value, scope, ctx);
    }
  };
  walkDeclarations(ast, program, "top");

  // 第二遍：遍历引用并沿作用域链解析到声明记录。
  const resolve = (name, scope) => {
    let current = scope;
    while (current) {
      if (current.decls.has(name)) return current.decls.get(name);
      current = current.parent;
    }
    return null;
  };
  const walkReferences = (node, scope, parent, key) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const item of node) walkReferences(item, scope, parent, key);
      return;
    }
    if (!node.type) return;
    const currentScope = scopeOf.get(node) || scope;
    if (node.type === "Identifier") {
      if (declOf.has(node)) return;
      if (parent) {
        if (parent.type === "MemberExpression" && key === "property" && !parent.computed) return;
        if (parent.type === "Property" && key === "key" && !parent.computed && !parent.shorthand) return;
        if ((parent.type === "MethodDefinition" || parent.type === "PropertyDefinition") && key === "key" && !parent.computed) return;
        if (
          (parent.type === "LabeledStatement" || parent.type === "BreakStatement" || parent.type === "ContinueStatement") &&
          key === "label"
        )
          return;
        if (parent.type === "ImportSpecifier" || parent.type === "ImportDefaultSpecifier" || parent.type === "ImportNamespaceSpecifier")
          return;
        if (parent.type === "ExportSpecifier" && key !== "local") return;
        if (parent.type === "MetaProperty") return;
      }
      const rec = resolve(node.name, currentScope);
      if (rec) rec.refs += 1;
      return;
    }
    // 对象简写 `{ foo }` 的 key/value 指向同一个标识符，只需按 value 计一次引用。
    if (node.type === "Property" && node.shorthand) {
      walkReferences(node.value, currentScope, node, "value");
      return;
    }
    for (const childKey of Object.keys(node)) {
      if (childKey === "loc" || childKey === "start" || childKey === "end" || childKey === "type") continue;
      const value = node[childKey];
      if (value && typeof value === "object") walkReferences(value, currentScope, node, childKey);
    }
  };
  walkReferences(ast, program, null, null);

  const problems = [];
  const seen = new Set();
  const collect = (node) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const item of node) collect(item);
      return;
    }
    const scope = scopeOf.get(node);
    if (scope && !seen.has(scope)) {
      seen.add(scope);
      for (const rec of scope.decls.values()) {
        if (rec.kind === "param" || rec.kind === "import") continue;
        if (rec.refs === 0) problems.push(rec);
      }
    }
    for (const key of Object.keys(node)) {
      if (key === "loc" || key === "start" || key === "end" || key === "type") continue;
      const value = node[key];
      if (value && typeof value === "object") collect(value);
    }
  };
  collect(ast);
  return problems;
}

test("game/src 没有声明后从未被引用的局部函数/变量", () => {
  const problems = [];
  for (const file of sourceFiles(SRC)) {
    const code = readFileSync(file, "utf8");
    for (const rec of findUnusedLocals(code)) {
      problems.push(`${path.relative(ROOT, file).split(path.sep).join("/")}:${rec.line} ${rec.kind} ${rec.name}`);
    }
  }
  assert.equal(problems.length, 0, `发现 ${problems.length} 处死局部声明：\n${problems.join("\n")}`);
});
