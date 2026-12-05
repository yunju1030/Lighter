import { parse, type DefaultTreeAdapterTypes as Tree } from "parse5";
import type { ProjectId, VersionId } from "./domain";
import { privatePath, walk, type SavedProject } from "./import-project";
import type { CodeLink, CodeScreen, Evidence } from "./journey-analysis";
import { readProjectRecord } from "./project-storage";

export type InspectionJourneySelector = { index: number } | { name: string };
type SourceLocation = Omit<Evidence, "snippet">;
type SourceKind = "transition" | "registration" | "control";

type InspectionConnection = Omit<CodeLink, "evidence" | "registration"> & {
  evidence: SourceLocation;
  registration?: SourceLocation;
  codeStatus: "confirmed" | "unconfirmed";
  browserStatus: "not-recorded";
};

type InspectionSource = {
  kind: SourceKind;
  file: string;
  versionId: VersionId;
  anchorLine: number;
  lines: { line: number; text: string }[];
};

export type InspectionInput = {
  projectId: ProjectId;
  journey: {
    index: number;
    name: string;
    steps: { screen: CodeScreen["id"]; label: string; file: string }[];
    transitions: InspectionConnection[];
    branches: InspectionConnection[];
  };
  sources: { connectionId: string; excerpts: InspectionSource[] }[];
};

const maxFileBytes = 512_000;
const maxInputText = 32_000;
const maxLineText = 360;

export function inspectablePath(path: string) {
  return /\.(?:html?|m?js|cjs)$/i.test(path) &&
    !/[\\:]/.test(path) && !privatePath(path) &&
    !path.split("/").some((part) => !part || /^(?:\.\.?|(?:api[-_.]?keys?|tokens?|passwords?)(?:[._-].*)?)$/i.test(part)) &&
    !Array.from(path).some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127);
}

function locationOf({ file, line, column }: Evidence): SourceLocation {
  return { file, line, column };
}

function projectConnection(edge: CodeLink): InspectionConnection {
  return {
    id: edge.id, from: edge.from, to: edge.to, state: edge.state,
    kind: edge.kind, trigger: edge.trigger, condition: edge.condition,
    destination: edge.destination, role: edge.role, evidence: locationOf(edge.evidence),
    registration: edge.registration && locationOf(edge.registration),
    codeStatus: edge.to || edge.state ? "confirmed" : "unconfirmed",
    // The stored analysis describes static code and has no browser execution record.
    browserStatus: "not-recorded",
  };
}

export function controlLocation(file: string, html: string, trigger: string): (SourceLocation & { offset: number }) | undefined {
  const normalized = (text: string) => text.replace(/\s+/g, " ").trim();
  function label(node: Tree.Node): string {
    if ("value" in node) return node.value;
    if ("tagName" in node && (node.tagName === "svg" || node.attrs.some(({ name, value }) => name === "aria-hidden" && value === "true"))) return "";
    return "childNodes" in node ? node.childNodes.map(label).join("") : "";
  }
  const matches = [...walk(parse(html, { sourceCodeLocationInfo: true }))].flatMap((node) => {
    if (!("tagName" in node) || !["a", "button", "input"].includes(node.tagName)) return [];
    const attr = (name: string) => node.attrs.find((item) => item.name === name)?.value;
    const location = node.sourceCodeLocation?.startTag;
    const text = normalized(attr("aria-label") || attr("value") || label(node));
    return location && text && text === normalized(trigger) ? [{
      file, line: location.startLine, column: location.startCol, offset: location.startOffset,
    }] : [];
  });
  return matches.length === 1 ? matches[0] : undefined;
}

/** Build a serializable payload from the same original archive versions used by the import analysis. */
export async function buildInspectionInput(record: SavedProject, selector: InspectionJourneySelector, personal = false): Promise<InspectionInput | null> {
  const { analysis, project, blobs } = record;
  if (!analysis) return null;
  const index = "index" in selector ? selector.index : analysis.journeys.findIndex(({ name }) => name === selector.name);
  const selected = Number.isSafeInteger(index) && index >= 0 ? analysis.journeys[index] : undefined;
  if (!selected) return null;

  const screens = new Map(analysis.graph.screens.map((screen) => [screen.id, screen]));
  const steps = selected.steps.flatMap(({ screen, label }) => {
    const page = screens.get(screen);
    return page ? [{ screen, label, file: page.path }] : [];
  });
  const graphEdges = new Map(analysis.graph.links.map((edge) => [edge.id, edge]));
  const transitions = selected.edges.flatMap((id, step) => {
    const edge = graphEdges.get(id);
    return edge?.from === selected.steps[step]?.screen && edge.to === selected.steps[step + 1]?.screen ? [edge] : [];
  });
  const stepIds = new Set(steps.map(({ screen }) => screen));
  const branches = selected.branches.flatMap((id) => {
    const edge = graphEdges.get(id);
    return edge && stepIds.has(edge.from) && (!edge.to || screens.has(edge.to)) ? [edge] : [];
  });
  // Keep source-backed parallel controls such as a skip link even when the
  // canvas only displays one of the connections between the same two steps.
  const shown = new Set([...transitions, ...branches].map(({ id }) => id));
  branches.push(...analysis.graph.links.filter((edge) => !shown.has(edge.id) && edge.to &&
    (edge.role === "forward" || edge.role === "branch") &&
    transitions.some((primary) => primary.from === edge.from && primary.to === edge.to)).slice(0, 16));
  if (personal) {
    const existing = new Set([...transitions, ...branches].map(({ id }) => id));
    const alternatives = analysis.graph.links.filter(({ from, id }) => stepIds.has(from) && !existing.has(id));
    alternatives.sort((a, b) => Number(/해지|취소|skip|cancel/i.test(b.trigger)) - Number(/해지|취소|skip|cancel/i.test(a.trigger)));
    const limit = Math.min(32, 48 - transitions.length);
    branches.splice(limit);
    branches.push(...alternatives.slice(0, limit - branches.length));
  }
  const registered = new Set(analysis.graph.files);
  const files = new Map(project.files.filter(({ path, originalPath }) => registered.has(path) &&
    inspectablePath(path) && inspectablePath(originalPath ?? path)).map((file) => [file.path, file]));
  const versions = new Map(project.versions.map((version) => [version.id, version]));
  const cache = new Map<string, Promise<{ versionId: VersionId; text: string; lines: string[] }>>();
  function original(path: string) {
    const file = files.get(path);
    const version = file && versions.get(file.originalVersionId);
    const blob = version && version.fileId === file?.id ? blobs[version.bytesRef] : undefined;
    if (!version || !blob || blob.size > maxFileBytes) return;
    let pending = cache.get(path);
    if (!pending) {
      pending = blob.text().then((text) => ({ versionId: version.id, text, lines: text.split(/\r\n?|\n/) }));
      cache.set(path, pending);
    }
    return pending;
  }

  let remaining = maxInputText;
  async function excerpt(location: SourceLocation, kind: SourceKind, expected?: string): Promise<InspectionSource | undefined> {
    if (remaining <= 0) return;
    const source = await original(location.file);
    const line = location.line;
    if (!source || !Number.isSafeInteger(line) || line < 1 || line > source.lines.length ||
        !Number.isSafeInteger(location.column) || location.column < 1 || location.column > source.lines[line - 1].length + 1) return;
    if (expected) {
      const normalized = expected.replace(/\r\n?/g, "\n");
      const followingLines = normalized.split("\n").length - 1;
      const textAtAnchor = [source.lines[line - 1].slice(location.column - 1),
        ...source.lines.slice(line, line + followingLines)].join("\n");
      if (!textAtAnchor.startsWith(normalized)) return;
    }
    // Event registration also needs the nearby state setup and change callbacks.
    const before = kind === "registration" && !/\.html?$/i.test(location.file) ? 22 : 2;
    const start = Math.max(1, line - before);
    const end = Math.min(source.lines.length, line + (kind === "registration" ? 8 : 3));
    const lines = source.lines.slice(start - 1, end).map((text, offset) => {
      const number = start + offset;
      const startColumn = number === line && location.column > maxLineText ? location.column - 1 : 0;
      return { line: number, text: text.slice(startColumn, startColumn + maxLineText) };
    });
    const size = lines.reduce((total, entry) => total + entry.text.length + 1, 0);
    if (size > remaining) return;
    remaining -= size;
    return { kind, file: location.file, versionId: source.versionId, anchorLine: line, lines };
  }

  const sources: InspectionInput["sources"] = [];
  for (const edge of [...transitions, ...branches]) {
    const excerpts: InspectionSource[] = [];
    const registration = edge.registration && await excerpt(edge.registration, "registration", edge.registration.snippet);
    if (registration) excerpts.push(registration);
    const transition = await excerpt(edge.evidence, "transition", edge.evidence.snippet);
    if (transition) excerpts.push(transition);
    const from = screens.get(edge.from);
    if (edge.kind === "script" && from && edge.evidence.file !== from.path && edge.registration?.file !== from.path) {
      const html = await original(from.path);
      const location = html && controlLocation(from.path, html.text, edge.trigger);
      const control = location && await excerpt(location, "control");
      if (control) excerpts.push(control);
    }
    if (excerpts.length) sources.push({ connectionId: edge.id, excerpts });
  }
  return {
    projectId: project.id,
    journey: { index, name: selected.name, steps, transitions: transitions.map(projectConnection), branches: branches.map(projectConnection) },
    sources,
  };
}

/** Browser entry point. An ID can only load the snapshot available in this browser's IndexedDB. */
export async function prepareInspectionInput(projectId: ProjectId, selector: InspectionJourneySelector): Promise<InspectionInput | null> {
  const record = await readProjectRecord(projectId);
  return record ? buildInspectionInput(record, selector) : null;
}
