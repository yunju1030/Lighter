import { fallbackJourneys, verifyJourneys, type CodeGraph, type Journey, type JourneyAnalysis } from "./journey-analysis";
import type { Project } from "./domain";

export async function analyzeProject(project: Project, blobs: Record<string, Blob>,
  group: (graph: CodeGraph) => Promise<unknown>): Promise<JourneyAnalysis> {
  const { extractCodeGraph } = await import("./journey-extract");
  const graph = await extractCodeGraph(project, blobs);
  const fallback = fallbackJourneys(graph);
  let suggested: Journey[] = [];
  if (graph.links.some(({ to }) => to)) {
    try { suggested = verifyJourneys(graph, await group(graph)); }
    catch { /* Keep the source-backed paths when AI grouping is unavailable. */ }
  }
  const matched = new Set<Journey>();
  const journeys = fallback.map((route) => {
    const exact = suggested.find((item) => item.edges.join() === route.edges.join());
    if (exact) matched.add(exact);
    return exact ? { ...exact, branches: [...new Set([...route.branches, ...exact.branches])] } : route;
  });
  for (const route of suggested) {
    if (!matched.has(route) && !journeys.some((item) =>
      item.name === route.name || item.steps.some(({ screen }) => screen === route.steps.at(-1)?.screen))) {
      journeys.push(route);
      matched.add(route);
    }
  }
  return { graph, journeys, status: matched.size ? "ai" : "code" };
}
