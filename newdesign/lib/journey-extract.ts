import { parse as parseJavaScript, type Node as AcornNode } from "acorn";
import { parse as parseHTML, type DefaultTreeAdapterTypes as Tree } from "parse5";
import type { Project } from "./domain";
import { isPrivateSource, linkRole, type CodeGraph, type CodeLink, type CodeScreen, type Evidence } from "./journey-analysis.ts";
import { resolveDestination, resolveLocal } from "./preview-navigation.ts";

type Source = { path: string; body: string; offset: number };
type ScriptUnit = { source: Source; completeText: string; parsed: Node; root: boolean };
type Node = AcornNode & {
  [key: string]: unknown;
  name?: string; value?: unknown; params?: Node[]; arguments?: Node[]; id?: Node; init?: Node;
};
const field = (node: Node | undefined | null, key: string) => node?.[key] as Node | undefined;
const list = (node: Node | undefined, key: string) => (node?.[key] as Node[] | undefined) ?? [];
const astNode = (value: unknown): value is Node => !!value && typeof value === "object" && "type" in value && "start" in value;

function children(node: Node) {
  return Object.values(node).flatMap((value) => Array.isArray(value) ? value.filter(astNode) : astNode(value) ? [value] : []);
}
function member(node: Node | undefined) {
  if (node?.type !== "MemberExpression") return;
  const property = field(node, "property");
  return node.computed ? typeof property?.value === "string" ? property.value : undefined : property?.name;
}
function namedFunction(node: Node | undefined) {
  return node?.type === "FunctionDeclaration" || node?.type === "FunctionExpression" || node?.type === "ArrowFunctionExpression";
}
function compact(value: string, limit = 160) { return value.replace(/\s+/g, " ").trim().slice(0, limit); }

function evidence(file: string, source: string, start: number, end: number): Evidence {
  const before = source.slice(0, start);
  return { file, line: before.split(/\r\n?|\n/).length, column: start - Math.max(before.lastIndexOf("\n"), before.lastIndexOf("\r")),
    snippet: source.slice(start, end).slice(0, 320) };
}

function extractScript(input: {
  units: ScriptUnit[]; screen: CodeScreen; elements: Tree.Element[];
  entryPath: string; paths: ReadonlySet<string>; screens: ReadonlyMap<string, CodeScreen>; add: (edge: Omit<CodeLink, "id">) => void;
}) {
  const { units, screen, elements, entryPath, paths, screens, add } = input;
  const origins = new WeakMap<Node, ScriptUnit>();
  const definitions = new Map<ScriptUnit, Map<string, Node>>();
  const aliases = new Map<ScriptUnit, Map<string, Node>>();
  function tokens(node: Node) {
    return compact(origins.get(node)?.source.body.slice(node.start, node.end) ?? "", 150);
  }
  function at(node: Node) {
    const { source, completeText } = origins.get(node)!;
    return evidence(source.path, completeText, source.offset + node.start, source.offset + node.end);
  }
  function definition(name: string, node: Node) {
    const unit = origins.get(node);
    if (!unit) return;
    const bound = definitions.get(unit)?.get(name) ?? aliases.get(unit)?.get(name);
    if (bound) return bound;
    for (const root of units) {
      if (!root.root || list(root.parsed, "body").some((item) => item.type === "ImportDeclaration" || item.type.startsWith("Export"))) continue;
      const global = definitions.get(root)?.get(name);
      if (global) return global;
    }
  }
  const bodyElement = elements.find((el) => el.tagName === "body");
  let budget = 30_000;

  type Value = string | number | boolean | Tree.Element | undefined;
  function evaluate(node: Node | undefined, vars = new Map<string, Value>(), depth = 0): Value {
    if (!node || depth > 18 || --budget < 0) return;
    const get = (part: Node | undefined) => evaluate(part, vars, depth + 1);
    if (node.type === "Literal" && ["string", "boolean", "number"].includes(typeof node.value)) return node.value as Value;
    if (node.type === "Identifier" && node.name) {
      if (vars.has(node.name)) return vars.get(node.name);
      return get(definition(node.name, node));
    }
    if (node.type === "UnaryExpression" && node.operator === "!") {
      const value = get(field(node, "argument"));
      return value === undefined ? undefined : !value;
    }
    if (node.type === "BinaryExpression" || node.type === "LogicalExpression") {
      const left = get(field(node, "left"));
      if (node.operator === "&&" && left === false) return false;
      if (node.operator === "||" && left === true) return true;
      const right = get(field(node, "right"));
      if (left === undefined || right === undefined) return;
      if (node.operator === "===" || node.operator === "==") return left === right;
      if (node.operator === "!==" || node.operator === "!=") return left !== right;
      if (node.operator === "+") {
        if (typeof left === "string" && ["string", "number"].includes(typeof right)) return left + String(right);
        if (typeof left === "number" && typeof right === "number") return left + right;
      }
      if (node.operator === "&&") return left && right;
      if (node.operator === "||") return left || right;
      if (node.operator === "??") return left;
    }
    if (node.type === "ConditionalExpression") {
      const test = get(field(node, "test"));
      if (test !== undefined) return get(field(node, test ? "consequent" : "alternate"));
    }
    if (node.type === "MemberExpression") {
      const object = field(node, "object");
      const key = member(node);
      if (key && member(object) === "dataset" && member(field(object, "object")) === "body") {
        return attr(bodyElement, "data-" + key.replace(/[A-Z]/g, (letter) => "-" + letter.toLowerCase()));
      }
    }
    if (node.type === "TemplateLiteral") {
      let value = "";
      const pieces = list(node, "quasis");
      const expressions = list(node, "expressions");
      for (const [index, piece] of pieces.entries()) {
        value += (piece.value as { cooked?: string }).cooked ?? "";
        if (index >= expressions.length) continue;
        const result = get(expressions[index]);
        if (typeof result === "string" || typeof result === "number") value += result;
        else if (/[?#]/.test(value)) value += "{동적 값}";
        else return;
      }
      return value;
    }
    if (node.type === "CallExpression") {
      const callee = field(node, "callee");
      const method = member(callee);
      const args = list(node, "arguments").map(get);
      const object = get(field(callee, "object"));
      if (typeof object === "string" && method === "startsWith" && typeof args[0] === "string") return object.startsWith(args[0]);
      if (typeof object === "string" && method === "slice" && typeof args[0] === "number") return object.slice(args[0]);
      if (field(callee, "object")?.name === "document" && typeof args[0] === "string") {
        if (method === "getElementById") return elements.find((element) => attr(element, "id") === args[0]);
        if (method === "querySelector" && /^#[\w-]+$/.test(args[0])) return elements.find((element) => "#" + attr(element, "id") === args[0]);
        if (method === "querySelector" && /^[a-z]+$/i.test(args[0])) return elements.find((element) => element.tagName === args[0]);
        if (method === "querySelector" && /^\.[\w-]+$/.test(args[0])) {
          const name = args[0].slice(1);
          return elements.find((element) => attr(element, "class")?.split(/\s+/).includes(name));
        }
      }
      const fn = callee?.name && definition(callee.name, callee);
      if (fn && namedFunction(fn)) {
        const bound = bind(fn, vars, args);
        const body = field(fn, "body");
        const result = body?.type === "BlockStatement"
          ? field(list(body, "body").find((statement) => statement.type === "ReturnStatement"), "argument") : body;
        return evaluate(result, bound, depth + 1);
      }
    }
  }

  function bind(fn: Node, vars: Map<string, Value>, args: Value[]) {
    const bound = new Map(vars);
    fn.params?.forEach((parameter, index) => { if (parameter.name) bound.set(parameter.name, args[index]); });
    return bound;
  }

  function collect(node: Node, unit: ScriptUnit, names: Map<string, Node>, depth = 0) {
    if (--budget < 0 || depth > 100) return;
    origins.set(node, unit);
    if (node.type === "VariableDeclarator" && node.id?.name && node.init) names.set(node.id.name, node.init);
    if (node.type === "FunctionDeclaration" && node.id?.name) names.set(node.id.name, node);
    for (const child of children(node)) collect(child, unit, names, depth + 1);
  }
  for (const unit of units) {
    const names = new Map<string, Node>();
    collect(unit.parsed, unit, names);
    definitions.set(unit, names);
  }
  const byFile = new Map(units.map((unit) => [unit.source.path, unit]));
  for (const unit of units) {
    const imports = new Map<string, Node>();
    for (const declaration of list(unit.parsed, "body")) {
      if (declaration.type !== "ImportDeclaration") continue;
      const raw = field(declaration, "source")?.value;
      const path = typeof raw === "string" ? resolveLocal(unit.source.path, raw)?.path : undefined;
      const imported = path ? byFile.get(path) ?? byFile.get(path + ".js") : undefined;
      if (!imported) continue;
      for (const specifier of list(declaration, "specifiers")) {
        const name = field(specifier, "imported")?.name;
        const local = field(specifier, "local")?.name;
        const binding = name ? definitions.get(imported)?.get(name)
          : list(imported.parsed, "body").find((item) => item.type === "ExportDefaultDeclaration");
        const value = name ? binding : field(binding, "declaration");
        if (value && local) imports.set(local, value);
      }
    }
    aliases.set(unit, imports);
  }

  type Trigger = { label: string; navigation: boolean; confirmed: boolean; where: Evidence };
  const isLocation = (node: Node | undefined) => node?.name === "location" && !definition("location", node) ||
    member(node) === "location" && ["window", "document", "self"].includes(field(node, "object")?.name ?? "");
  function route(node: Node, raw: Value, conditions: string[], trigger: Trigger, state?: string) {
    const resolved = typeof raw === "string" ? resolveDestination(screen.path, raw, paths) : undefined;
    const destination = resolved && trigger.confirmed && screens.get(resolved.path);
    add({
      from: screen.id, to: destination ? destination.id : undefined, state: trigger.confirmed ? state : undefined, kind: "script", trigger: trigger.label,
      condition: [...new Set([...conditions, ...(typeof raw === "string" && raw.includes("{동적 값}") ? ["쿼리 또는 앵커 값은 실행 시 결정"] : [])])].join(" · ").slice(0, 400),
      destination: typeof raw === "string" ? raw.slice(0, 280) : state ?? tokens(node),
      role: linkRole(trigger.label, trigger.navigation, resolved?.path === entryPath),
      evidence: at(node), registration: trigger.where,
    });
  }
  function trace(node: Node, vars: Map<string, Value>, conditions: string[], trigger: Trigger, depth = 0) {
    if (--budget < 0 || depth > 32 || namedFunction(node)) return;
    if (node.type === "IfStatement") {
      const test = field(node, "test")!;
      const value = evaluate(test, vars);
      const yes = field(node, "consequent");
      const no = field(node, "alternate");
      if (value !== false && yes) trace(yes, vars, value === true ? conditions : [...conditions, tokens(test)], trigger, depth + 1);
      if (value !== true && no) trace(no, vars, value === false ? conditions : [...conditions, "아님 " + tokens(test)], trigger, depth + 1);
      return;
    }
    if (node.type === "BlockStatement") {
      let guards = conditions;
      for (const step of list(node, "body")) {
        trace(step, vars, guards, trigger, depth + 1);
        if (step.type === "ReturnStatement") break;
        const branch = field(step, "consequent");
        if (step.type === "IfStatement" && !field(step, "alternate") &&
            (branch?.type === "ReturnStatement" || (branch?.type === "BlockStatement" && list(branch, "body")[0]?.type === "ReturnStatement"))) {
          const test = field(step, "test")!;
          const value = evaluate(test, vars);
          if (value === true) break;
          if (value === undefined) guards = [...guards, "아님 " + tokens(test)];
        }
      }
      return;
    }
    if (node.type === "AssignmentExpression" && node.operator === "=") {
      const left = field(node, "left");
      if (isLocation(left) || member(left) === "href" && isLocation(field(left, "object"))) {
        route(node, evaluate(field(node, "right"), vars), conditions, trigger);
        return;
      }
    }
    if (node.type === "CallExpression") {
      const callee = field(node, "callee");
      const method = member(callee);
      const object = field(callee, "object");
      if (method && ["assign", "replace"].includes(method) && isLocation(object)) {
        route(node, evaluate(list(node, "arguments")[0], vars), conditions, trigger);
        return;
      }
      if (method === "showModal") {
        const dialog = evaluate(object, vars);
        const state = dialog && typeof dialog === "object" && dialog.tagName === "dialog"
          ? compact(nodeText(dialog)) || attr(dialog, "id") || "모달 열기" : undefined;
        route(node, undefined, conditions, trigger, state);
        return;
      }
      const helper = callee?.name && definition(callee.name, callee);
      const block = helper && namedFunction(helper) ? field(helper, "body") : undefined;
      if (helper && block) trace(block, bind(helper, vars, list(node, "arguments").map((arg) => evaluate(arg, vars))), conditions, trigger, depth + 1);
    }
    if (node.type === "VariableDeclarator" && node.id?.name) vars.set(node.id.name, evaluate(node.init, vars));
    for (const child of children(node)) trace(child, vars, conditions, trigger, depth + 1);
  }

  function scan(node: Node, conditions: string[], depth = 0) {
    if (--budget < 0 || depth > 100) return;
    if (node.type === "IfStatement") {
      const test = field(node, "test")!;
      const value = evaluate(test);
      const yes = field(node, "consequent");
      const no = field(node, "alternate");
      if (value !== false && yes) scan(yes, value === true ? conditions : [...conditions, tokens(test)], depth + 1);
      if (value !== true && no) scan(no, value === false ? conditions : [...conditions, "아님 " + tokens(test)], depth + 1);
      return;
    }
    if (node.type === "CallExpression" && member(field(node, "callee")) === "addEventListener") {
      const [event, handler] = list(node, "arguments");
      const type = event?.value;
      if (type === "click" || type === "submit" || type === "change") {
        const sourceNode = field(field(node, "callee"), "object");
        const element = evaluate(sourceNode);
        const elementNode = element && typeof element === "object" ? element : undefined;
        const fn = handler?.name ? definition(handler.name, handler) : handler;
        const callback = fn && namedFunction(fn) ? field(fn, "body") : undefined;
        if (callback) trace(callback, new Map(), elementNode ? conditions : [...conditions, "이벤트 요소를 정적으로 확인하지 못함"], {
          label: elementNode ? label(elementNode) || String(type) : sourceNode ? tokens(sourceNode) + " · " + type : String(type),
          navigation: !!elementNode && inNavigation(elementNode), confirmed: !!elementNode, where: at(node),
        });
      }
      return;
    }
    for (const child of children(node)) scan(child, conditions, depth + 1);
  }
  for (const unit of units) scan(unit.parsed, []);
}

function attr(node: Tree.Element | undefined, key: string) { return node?.attrs.find(({ name }) => name === key)?.value; }
function nodeText(node: Tree.Node): string {
  if ("tagName" in node && ["script", "style", "svg"].includes(node.tagName)) return "";
  if ("value" in node) return node.value;
  return "childNodes" in node ? node.childNodes.map(nodeText).join(" ") : "";
}
function label(node: Tree.Element) { return compact(attr(node, "aria-label") || nodeText(node) || attr(node, "value") || attr(node, "title") || ""); }
function inNavigation(node: Tree.Element) {
  for (let current: Tree.ParentNode | null = node; current && "tagName" in current; current = current.parentNode) {
    if (["header", "nav"].includes(current.tagName) || attr(current, "role") === "navigation") return true;
  }
  return false;
}

function htmlElements(node: Tree.Node): Tree.Element[] {
  const result: Tree.Element[] = [];
  const stack = [node];
  while (stack.length) {
    const item = stack.pop()!;
    if ("tagName" in item) result.push(item);
    if ("childNodes" in item) {
      for (let i = item.childNodes.length - 1; i >= 0; i--) stack.push(item.childNodes[i]);
    }
  }
  return result;
}

export async function extractCodeGraph(project: Pick<Project, "files" | "versions" | "screens" | "pages" | "entryPageId">, blobs: Record<string, Blob>): Promise<CodeGraph> {
  const files = new Map(project.files.filter((file) => !isPrivateSource(file.originalPath ?? file.path)).map((file) => [file.path, file]));
  const versions = new Map(project.versions.map((version) => [version.id, version.bytesRef]));
  const cache = new Map<string, Promise<string>>();
  const read = (path: string) => {
    if (!cache.has(path)) {
      const file = files.get(path);
      const blob = file && blobs[versions.get(file.workingVersionId) ?? ""];
      cache.set(path, blob && blob.size <= 512_000 ? blob.text() : Promise.resolve(""));
    }
    return cache.get(path)!;
  };
  const entry = project.screens.find((screen) => screen.pageId === project.entryPageId)!.id;
  const screens = await Promise.all(project.screens.map(async (screen) => {
    const page = project.pages.find(({ id }) => id === screen.pageId)!;
    const path = project.files.find(({ id }) => id === page.entryFileId)!.path;
    const html = await read(path);
    const elements = htmlElements(parseHTML(html, { sourceCodeLocationInfo: true }));
    const scripts = elements.flatMap((node) => {
      const src = node.tagName === "script" && attr(node, "src");
      const pathToScript = src ? resolveLocal(path, src)?.path : undefined;
      return pathToScript && /\.(?:m?js|cjs)$/i.test(pathToScript) && files.has(pathToScript) ? [pathToScript] : [];
    });
    return { screen: {
      id: screen.id, path, title: page.title, heading: label(elements.find(({ tagName }) => tagName === "h1") ?? elements[0]),
      ui: elements.filter((el) => ["a", "button", "label", "h2"].includes(el.tagName) && !inNavigation(el)).map(label).filter(Boolean).slice(0, 26),
      scripts: [...new Set(scripts)],
    }, html, elements };
  }));
  const byPath = new Map(screens.map(({ screen }) => [screen.path, screen]));
  const paths = new Set(byPath.keys());
  const entryPath = screens.find(({ screen }) => screen.id === entry)!.screen.path;
  const links: CodeLink[] = [];
  const parsed = new Map<string, Node | null>();
  for (const { screen, html, elements } of screens) {
    const seen = new Set<string>();
    const add = (edge: Omit<CodeLink, "id">) => {
      const key = JSON.stringify([edge.kind, edge.trigger, edge.to, edge.state, edge.destination, edge.evidence.line]);
      if (seen.has(key) || links.length >= 9500) return;
      seen.add(key);
      links.push({ ...edge, id: "edge-" + links.length });
    };
    for (const element of elements) {
      const key = element.tagName === "form" ? "action" : ["a", "area"].includes(element.tagName) ? "href" : undefined;
      const raw = key && attr(element, key);
      const range = key && element.sourceCodeLocation?.attrs?.[key];
      if (!raw || !range || raw.startsWith("#") || /^(?:https?:|mailto:|tel:|\/\/)/i.test(raw)) continue;
      const target = resolveDestination(screen.path, raw, paths);
      if (target?.path === screen.path && !target.query) continue;
      const post = element.tagName === "form" && /post/i.test(attr(element, "method") ?? "");
      const trigger = label(element) || (element.tagName === "form" ? "폼 제출" : "HTML 링크");
      add({ from: screen.id, to: target && !post ? byPath.get(target.path)?.id : undefined,
        kind: "html", trigger, condition: post ? "서버 폼 제출" : "", destination: raw.slice(0, 280),
        role: linkRole(trigger, inNavigation(element), target?.path === entryPath),
        evidence: evidence(screen.path, html, range.startOffset, range.endOffset) });
    }
    const sources: Source[] = [];
    for (const path of screen.scripts) sources.push({ path, body: await read(path), offset: 0 });
    for (const node of elements) {
      if (node.tagName !== "script" || attr(node, "src") || !/^(?:|module|(?:text|application)\/javascript)$/i.test(attr(node, "type") ?? "")) continue;
      const offset = node.sourceCodeLocation?.startTag?.endOffset;
      const end = node.sourceCodeLocation?.endTag?.startOffset;
      if (offset !== undefined && end !== undefined && end > offset) sources.push({ path: screen.path, body: html.slice(offset, end), offset });
    }
    const units: ScriptUnit[] = [];
    const seenScripts = new Set(sources.map((source) => source.path));
    for (let index = 0; index < sources.length && index < 60; index++) {
      const source = sources[index];
      if (!source.body.trim()) continue;
      const key = source.path + ":" + source.offset;
      if (!parsed.has(key)) {
        try { parsed.set(key, parseJavaScript(source.body, { ecmaVersion: "latest", sourceType: "module" }) as unknown as Node); }
        catch { parsed.set(key, null); }
      }
      const ast = parsed.get(key);
      if (!ast) continue;
      units.push({ source, completeText: source.path === screen.path ? html : source.body, parsed: ast,
        root: source.path === screen.path || screen.scripts.includes(source.path) });
      for (const statement of list(ast, "body")) {
        if (statement.type !== "ImportDeclaration") continue;
        const literal = field(statement, "source")?.value;
        if (typeof literal !== "string" || !/^(?:\.{1,2}\/|\/(?!\/))/.test(literal)) continue;
        const raw = resolveLocal(source.path, literal)?.path;
        const path = raw && (files.has(raw) ? raw : files.has(raw + ".js") ? raw + ".js" : undefined);
        if (!path || seenScripts.has(path) || !/\.(?:m?js|cjs)$/i.test(path)) continue;
        seenScripts.add(path);
        sources.push({ path, body: await read(path), offset: 0 });
      }
    }
    if (units.length) extractScript({ units, screen, elements, entryPath, paths, screens: byPath, add });
  }
  return { entry, files: [...files.keys()], screens: screens.map(({ screen }) => screen), links };
}
