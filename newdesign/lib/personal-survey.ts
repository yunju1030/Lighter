import { parse, type Node as AcornNode } from "acorn";
import { resolveLocal } from "./preview-navigation";

type Node = AcornNode & { [key: string]: unknown; name?: string; value?: unknown };
const child = (node: Node | undefined, key: string) => node?.[key] as Node | undefined;
const list = (node: Node | undefined, key: string) => (node?.[key] as Node[] | undefined) ?? [];
const isNode = (value: unknown): value is Node => !!value && typeof value === "object" && "type" in value && "start" in value;

/** Verify an early return before a code-backed transition and bind its predicate to the question's radios. */
export function verifySurveyGuard(source: string, buttonId: string, radioName: string, from: string, destination: string, registrationLine?: number) {
  let ast: Node;
  try {
    const parsed = parse(source, { ecmaVersion: "latest", sourceType: "module", locations: true });
    if (!isNode(parsed)) return;
    ast = parsed;
  }
  catch { return; }
  const nodes: Node[] = [];
  function collect(node: Node) {
    nodes.push(node);
    for (const item of Object.values(node)) {
      if (Array.isArray(item)) item.filter(isNode).forEach(collect);
      else if (isNode(item)) collect(item);
    }
  }
  collect(ast);
  const literal = (node: Node | undefined) => node?.type === "Literal" ? node.value : undefined;
  const definition = (name: string | undefined, reference: Node | undefined) => {
    if (!name || !reference) return;
    const scopeOf = (definition: Node) => nodes.findLast((node) =>
      (node.type === "BlockStatement" || node.type === "Program") && node.start <= definition.start && node.end >= definition.end);
    const definitions = nodes.filter((node) => node.type === "VariableDeclarator" && child(node, "id")?.name === name && node.start < reference.start)
      .filter((node) => {
        const scope = scopeOf(node);
        return scope && scope.start <= reference.start && scope.end >= reference.end;
      });
    return definitions.length === 1 ? child(definitions[0], "init") : undefined;
  };
  for (const call of nodes) {
    const args = list(call, "arguments");
    const method = child(call, "callee");
    if (call.type !== "CallExpression" || child(method, "property")?.name !== "addEventListener" || literal(args[0]) !== "click") continue;
    const target = child(method, "object");
    const binding = target?.type === "Identifier" ? definition(target.name, target) : target;
    if (binding?.type !== "CallExpression" || literal(list(binding, "arguments")[0]) !== buttonId) continue;
    const callback = args[1];
    if (!callback?.loc || (registrationLine !== undefined && call.loc?.start.line !== registrationLine)) continue;
    const statements = list(child(callback, "body"), "body");
    const transition = statements.find((statement) => nodes.some((node) => node.type === "Literal" &&
      node.start >= statement.start && node.end <= statement.end && typeof node.value === "string" &&
      resolveLocal(from, node.value)?.path === destination));
    if (!transition) continue;
    for (const statement of statements) {
      if (statement.type !== "IfStatement" || !statement.loc || statement.end > transition.start) continue;
      const consequent = child(statement, "consequent");
      const only = consequent?.type === "BlockStatement" && list(consequent, "body").length === 1 ? list(consequent, "body")[0] : consequent;
      const test = child(statement, "test");
      const predicate = child(test, "argument");
      if (only?.type !== "ReturnStatement" || test?.operator !== "!" || predicate?.type !== "CallExpression") continue;
      const selector = definition(child(predicate, "callee")?.name, predicate);
      const findCall = child(selector, "body");
      const findMember = child(findCall, "callee");
      const reader = list(findCall, "arguments")[0];
      const read = child(reader, "body");
      if (child(findMember, "property")?.name !== "find" || child(read, "property")?.name !== "checked" ||
        child(read, "object")?.name !== list(reader, "params")[0]?.name) continue;
      const radios = definition(child(findMember, "object")?.name, findMember);
      const query = radios && list(radios, "elements")[0];
      const queryCall = child(query, "argument");
      const css = literal(list(queryCall, "arguments")[0]);
      if (child(child(queryCall, "callee"), "property")?.name !== "querySelectorAll" ||
        typeof css !== "string" || css.match(/\[name\s*=\s*['"]([^'"]+)['"]\]/)?.[1] !== radioName) continue;
      // A disabled button alone cannot show that answering unlocks it. Trace the
      // change listener on this group back to the same button and selection.
      const writes = nodes.filter((node) => {
        const left = child(node, "left");
        return node.type === "AssignmentExpression" && child(left, "property")?.name === "disabled" &&
          definition(child(left, "object")?.name, left) === binding;
      });
      const write = writes.length === 1 ? writes[0] : undefined;
      const value = child(write, "right");
      const matchesSelection = write?.operator === "=" && value?.operator === "!" &&
        definition(child(child(value, "argument"), "callee")?.name, value) === selector;
      const update = matchesSelection && nodes.find((fn) => fn.type === "FunctionDeclaration" &&
        list(child(fn, "body"), "body").some((line) => child(line, "expression") === write));
      const wired = update && nodes.some((loop) => {
        const each = child(loop, "callee");
        const visit = list(loop, "arguments")[0];
        if (!visit || child(each, "property")?.name !== "forEach" || definition(child(each, "object")?.name, each) !== radios) return false;
        return nodes.some((event) => {
          if (event.start < visit.start || event.end > visit.end || event.type !== "CallExpression") return false;
          const listener = child(event, "callee");
          const [type, handler] = list(event, "arguments");
          return child(listener, "property")?.name === "addEventListener" &&
            child(listener, "object")?.name === list(visit, "params")[0]?.name &&
            (literal(type) === "change" || literal(type) === "input") && handler?.name === child(update, "id")?.name;
        });
      });
      const cite = (node: Node) => ({ line: node.loc!.start.line, text: source.slice(node.start, node.end) });
      return { blocked: cite(statement), enabled: wired && write ? cite(write) : undefined, advance: cite(transition) };
    }
  }
}
