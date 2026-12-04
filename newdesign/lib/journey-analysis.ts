import type { ScreenId } from "./domain";

export type Evidence = { file: string; line: number; column: number; snippet: string };
export type CodeScreen = { id: ScreenId; path: string; title: string; heading: string; ui: string[]; scripts: string[] };
export type CodeLink = {
  id: string; from: ScreenId; to?: ScreenId; state?: string;
  kind: "html" | "script"; trigger: string; condition: string; destination: string;
  role: "forward" | "menu" | "back" | "branch";
  evidence: Evidence; registration?: Evidence;
};
export type CodeGraph = { entry: ScreenId; files: string[]; screens: CodeScreen[]; links: CodeLink[] };
export type Journey = { name: string; steps: { screen: ScreenId; label: string }[]; edges: string[]; branches: string[] };
export type JourneyAnalysis = { graph: CodeGraph; journeys: Journey[]; status: "ai" | "code" };

const terminal = /완료|예약됨|설정됨|해지됐|해지되었|success|complete|finished|thank you/i;
const cancellation = /해지|구독 취소|cancel|unsubscribe/i;
const signup = /가입|요금제|결제 확인|체험 시작|sign[ -]?up|checkout|subscription plan|pricing/i;

export function isPrivateSource(path: string) {
  return path.split("/").some((part) => /^\.|^(?:node_modules|__MACOSX|secrets?|credentials?|config|settings)(?:$|[._-])|\.(?:pem|key|pfx|p12|env|ini|toml|ya?ml|conf|config)$/i.test(part));
}

export function linkRole(trigger: string, navigation: boolean, returnsToEntry: boolean): CodeLink["role"] {
  if (navigation || /요금제.{0,6}변경|change plan/i.test(trigger)) return "menu";
  if (/유지|제안.{0,20}수락|전환.{0,10}받기|keep\b|accept.{0,14}offer/i.test(trigger)) return "branch";
  if (returnsToEntry || /이전|뒤로|돌아|내 계정으로|홈으로|^홈$|^back\b|return/i.test(trigger)) return "back";
  return "forward";
}

export function shortScreen(screen: CodeScreen) {
  const title = screen.title.replace(/^.*?\s[—–|]\s/, "").trim();
  if (/해지.*(?:완료|됐|되었)/.test(title)) return "해지 완료";
  if (/해지.*혜택/.test(title)) return "혜택 안내";
  if (/해지 사유/.test(title)) return "해지 사유";
  if (/다른 이용권|해지.*제안/.test(title)) return "이용권 제안";
  if (screen.ui.some((text) => /요금제로 계속|continue with.*plan/i.test(text))) return "요금제 선택";
  return title.slice(0, 48) || screen.path;
}

export function flowName(screens: CodeScreen[]) {
  const text = screens.slice(1).map((screen) => shortScreen(screen)).join(" ");
  if (cancellation.test(text)) return "해지 흐름";
  if (signup.test(text)) return "가입 흐름";
  return `${shortScreen(screens[0])} → ${shortScreen(screens.at(-1)!)}`;
}

export function fallbackJourneys(graph: CodeGraph): Journey[] {
  const screens = new Map(graph.screens.map((screen) => [screen.id, screen]));
  const forward = graph.links.filter((edge) => edge.to && edge.role === "forward"
    && !terminal.test(shortScreen(screens.get(edge.from)!)));
  const incoming = new Set(forward.map((edge) => edge.to));
  const outgoing = new Map<ScreenId, CodeLink[]>();
  for (const edge of forward) outgoing.set(edge.from, [...(outgoing.get(edge.from) ?? []), edge]);
  const roots = [...outgoing.keys()].filter((id) => !incoming.has(id));
  const paths: CodeLink[][] = [];
  function extend(id: ScreenId, route: CodeLink[], visited: Set<ScreenId>) {
    if (paths.length >= 150) return;
    const next = route.length < 16 ? (outgoing.get(id) ?? []).filter((edge) => !visited.has(edge.to!)) : [];
    if (!next.length) { if (route.length) paths.push(route); return; }
    for (const edge of next) extend(edge.to!, [...route, edge], new Set([...visited, edge.to!]));
  }
  for (const root of roots.length ? roots : [...outgoing.keys()]) extend(root, [], new Set([root]));
  const entryLinks = new Set(graph.links.filter(({ from }) => from === graph.entry).map(({ to }) => to));
  paths.sort((a, b) => b.length - a.length || Number(entryLinks.has(b[0].from)) - Number(entryLinks.has(a[0].from)));
  const journeys = new Map<string, Journey>();
  for (const path of paths) {
    const route = path[0].from === graph.entry && path.length >= 3 && path.slice(1).some(({ kind }) => kind === "script")
      ? path.slice(1) : path;
    const steps = [route[0].from, ...route.map((edge) => edge.to!)];
    if (steps.length < 3) continue;
    const name = flowName(steps.map((id) => screens.get(id)!));
    if (journeys.has(name)) continue;
    const edges = route.map((edge) => edge.id);
    const branches = graph.links.filter((edge) => edge.to && steps.includes(edge.from) && !edges.includes(edge.id)
      && (edge.role === "branch" || (edge.role === "forward" && !steps.includes(edge.to) && !terminal.test(shortScreen(screens.get(edge.from)!))))).map((edge) => edge.id);
    journeys.set(name, { name, steps: steps.map((id) => ({ screen: id, label: shortScreen(screens.get(id)!) })), edges, branches });
  }
  return [...journeys.values()].sort((a, b) => Number(b.name === "가입 흐름") - Number(a.name === "가입 흐름")).slice(0, 8);
}

export function verifyJourneys(graph: CodeGraph, value: unknown): Journey[] {
  if (!Array.isArray(value)) return [];
  const byId = new Map(graph.links.map((edge) => [edge.id, edge]));
  const known = new Set(graph.screens.map((screen) => screen.id));
  const journeys: Journey[] = [];
  for (const item of value.slice(0, 12)) {
    if (!item || typeof item.name !== "string" || !item.name.trim() ||
        !Array.isArray(item.steps) || item.steps.length < 2 || item.steps.length > 24 ||
        !Array.isArray(item.edges) || item.edges.length !== item.steps.length - 1 ||
        !item.steps.every((step: { screen: ScreenId; label: string } | null) =>
          step && known.has(step.screen) && typeof step.label === "string" && step.label.trim())) continue;
    const steps: Journey["steps"] = item.steps.map(({screen, label}: Journey["steps"][number]) => ({screen, label: label.slice(0, 55)}));
    if (new Set(steps.map(({ screen }) => screen)).size !== steps.length) continue;
    const edges: string[] = item.edges;
    if (!edges.every((id, index) => {
      const edge = byId.get(id);
      return edge?.from === steps[index].screen && edge.to === steps[index + 1].screen && edge.role === "forward";
    })) continue;
    const branches: string[] = (Array.isArray(item.branches) ? item.branches.slice(0, 16) : []).filter((id: string) => {
      const edge = byId.get(id);
      return edge?.to && !edges.includes(id) && (edge.role === "branch" || edge.role === "forward") && steps.some(({ screen }) => screen === edge.from);
    });
    journeys.push({ name: item.name.trim().slice(0, 45), steps, edges, branches: [...new Set(branches)] });
  }
  return journeys;
}
