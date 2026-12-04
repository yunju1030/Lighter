import { isPrivateSource, type CodeGraph } from "../../../lib/journey-analysis";
import { resolveDestination } from "../../../lib/preview-navigation";
import { groupJourneys } from "../../../lib/server/journey-ai";

function readGraph(input: unknown): CodeGraph | null {
  if (!input || typeof input !== "object") return null;
  const graph = input as CodeGraph;
  if (!Array.isArray(graph.screens) || !graph.screens.length || graph.screens.length > 1000 ||
      !Array.isArray(graph.links) || graph.links.length > 9500) return null;
  const line = (value: unknown, max: number) => typeof value === "string" && value.length <= max;
  if (!graph.screens.every((screen) => screen && /^screen:\d+$/.test(screen.id) && line(screen.path, 1024)
    && !isPrivateSource(screen.path) && line(screen.title, 160) && line(screen.heading, 160) &&
    Array.isArray(screen.ui) && screen.ui.length <= 26 && screen.ui.every((label) => line(label, 160)) &&
    Array.isArray(screen.scripts) && screen.scripts.every((path) => line(path, 1024) && !isPrivateSource(path)))) return null;
  const ids = new Set(graph.screens.map(({ id }) => id));
  const validEvidence = (value: CodeGraph["links"][number]["evidence"]) => value && line(value.file, 1024) &&
    !isPrivateSource(value.file) && /\.(?:html?|m?js|cjs)$/i.test(value.file) &&
    Number.isSafeInteger(value.line) && value.line > 0 && Number.isSafeInteger(value.column) && value.column > 0 &&
    line(value.snippet, 320);
  if (ids.size !== graph.screens.length || !ids.has(graph.entry) ||
    !graph.links.every((edge) => edge && /^edge-\d+$/.test(edge.id) && ids.has(edge.from) && (!edge.to || ids.has(edge.to)) &&
      ["html", "script"].includes(edge.kind) && ["forward", "back", "branch", "menu"].includes(edge.role) &&
      line(edge.trigger, 170) && line(edge.condition, 400) && line(edge.destination, 280) && (!edge.state || line(edge.state, 160)) &&
      validEvidence(edge.evidence) && (!edge.registration || validEvidence(edge.registration)))) return null;
  if (new Set(graph.links.map(({ id }) => id)).size !== graph.links.length) return null;
  const byId = new Map(graph.screens.map((screen) => [screen.id, screen.path]));
  const paths = new Set(byId.values());
  if (paths.size !== byId.size) return null;
  const links = graph.links.filter((edge) => !edge.to ||
    resolveDestination(byId.get(edge.from)!, edge.destination, paths)?.path === byId.get(edge.to));
  return { entry: graph.entry, screens: graph.screens, links, files: [] };
}

export async function POST(request: Request) {
  const maxBytes = 6 * 1024 * 1024;
  if (Number(request.headers.get("content-length")) > maxBytes) return Response.json({ journeys: [] }, { status: 413 });
  try {
    const reader = request.body?.getReader();
    if (!reader) return Response.json({ journeys: [] }, { status: 400 });
    let size = 0;
    let body = "";
    const decoder = new TextDecoder();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) { await reader.cancel(); return Response.json({ journeys: [] }, { status: 413 }); }
      body += decoder.decode(value, { stream: true });
    }
    const graph = readGraph(JSON.parse(body + decoder.decode()));
    if (!graph) return Response.json({ journeys: [] }, { status: 400 });
    const journeys = await groupJourneys(graph, AbortSignal.any([request.signal, AbortSignal.timeout(14_000)]));
    return Response.json({ journeys });
  } catch {
    return Response.json({ journeys: [] }, { status: 422 });
  }
}
