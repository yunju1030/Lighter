import type { ScreenId } from "./domain";
import type { CanvasPoint } from "./import-project";
import type { CodeGraph, CodeLink, Journey } from "./journey-analysis";

const column = 590;
const row = 665;

export function journeyEdges(graph: CodeGraph, journey: Journey | undefined) {
  if (!journey) return graph.links.filter((edge) => edge.to && edge.role !== "menu" && edge.role !== "back");
  const visible = new Set([...journey.edges, ...journey.branches]);
  return graph.links.filter((edge) => visible.has(edge.id));
}

export function arrangeJourney(graph: CodeGraph, journey?: Journey): Record<ScreenId, CanvasPoint> {
  const positions: Record<string, CanvasPoint> = {};
  if (!journey) {
    const pages = [graph.entry, ...graph.screens.map(({ id }) => id).filter((id) => id !== graph.entry)];
    pages.forEach((id, index) => { positions[id] = { x: (index % 4) * column, y: Math.floor(index / 4) * row }; });
    return positions;
  }
  journey.steps.forEach(({ screen }, index) => { positions[screen] = { x: index * column, y: 0 }; });
  const branches = new Set(journey.branches);
  const rows = new Map<number, number>();
  for (const edge of graph.links.filter(({ id }) => branches.has(id))) {
    if (!edge.to || positions[edge.to] || !positions[edge.from]) continue;
    const x = positions[edge.from].x;
    const lane = (rows.get(x) ?? 0) + 1;
    rows.set(x, lane);
    positions[edge.to] = { x, y: lane * row };
  }
  return positions;
}

export function edgeLabel(edge: CodeLink) {
  return edge.to || edge.state ? edge.condition ? "조건부 · 코드에서 확인" : "코드에서 확인" : "연결 미확인";
}
