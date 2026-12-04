import { parse, type DefaultTreeAdapterTypes as Tree } from "parse5";
import { walk, type SavedProject } from "./import-project";
import type { InspectionObservation } from "./inspection-result";
import { buildInspectionInput } from "./inspection-input";
import { readSource, sourceLines, type ReviewRange } from "./review-revision";

export async function prepareReviewRevision(record: SavedProject, flow: number, observation: InspectionObservation, path: string) {
  const input = await buildInspectionInput(record, { index: flow });
  if (!input) return null;
  const related = new Set(observation.code.map(({ connectionId }) => connectionId));
  const files = new Map(record.project.files.map((file) => [file.path, file]));
  const anchors = new Map<string, { first: number; last: number }[]>();
  let regionLine: number | undefined;
  for (const { connectionId, excerpts } of input.sources) {
    if (!related.has(connectionId)) continue;
    for (const excerpt of excerpts) {
      const list = anchors.get(excerpt.file) ?? [];
      const margin = excerpt.kind === "control" ? 6 : 0;
      list.push({ first: Math.max(1, excerpt.lines[0].line - margin), last: excerpt.lines.at(-1)!.line + margin });
      anchors.set(excerpt.file, list);
      if (excerpt.file === path && excerpt.kind === "control") regionLine ??= excerpt.anchorLine;
    }
  }
  regionLine ??= observation.code.find((citation) => citation.file === path)?.line;
  const ranges: ReviewRange[] = [];
  let remaining = 25_000;
  for (const [filePath, spans] of anchors) {
    const file = files.get(filePath);
    if (!file) continue;
    const version = record.project.versions.find((item) => item.id === file.workingVersionId && item.fileId === file.id);
    const blob = version && record.blobs[version.bytesRef];
    if (!version || !blob || blob.size > 512_000) continue;
    const source = await readSource(blob);
    const lines = sourceLines(source);
    const citations = observation.code.filter((citation) => citation.file === filePath);
    if (!citations.every(({ line, text }) => lines[line - 1]?.text.replace(/^\uFEFF/, "").startsWith(text))) continue;
    if (filePath === path && regionLine !== undefined) {
      const document = parse(source, { sourceCodeLocationInfo: true });
      const containers = [...walk(document)].filter((node): node is Tree.Element => {
        if (!("tagName" in node) || !["form", "main", "section"].includes(node.tagName)) return false;
        const loc = node.sourceCodeLocation;
        return !!loc && loc.startLine <= regionLine! && loc.endLine >= regionLine!;
      });
      const container = containers.at(-1);
      if (container) {
        for (const legend of [...walk(container)].filter((node): node is Tree.Element =>
          "tagName" in node && node.tagName === "legend").slice(0, 4)) {
          const loc = legend.sourceCodeLocation;
          if (loc && loc.endLine - loc.startLine < 12) spans.push({ first: loc.startLine, last: loc.endLine });
        }
      }
    }
    const merged: typeof spans = [];
    for (const span of spans.sort((a, b) => a.first - b.first)) {
      const previous = merged.at(-1);
      if (previous && span.first <= previous.last + 1 && span.last - previous.first < 65) {
        previous.last = Math.max(previous.last, span.last);
      } else merged.push({ ...span });
    }
    for (const { first, last } of merged) {
      const excerpt = lines.slice(first - 1, last).map(({ text }) => text);
      const length = excerpt.join("\n").length;
      if (!length || length > remaining || excerpt.some((line) => line.length > 2200) || ranges.length >= 8) continue;
      ranges.push({ id: ranges.length, fileId: file.id, path: file.path, versionId: version.id, firstLine: first, lines: excerpt });
      remaining -= length;
    }
  }
  if (!ranges.length || !observation.code.every(({ file, line }) => ranges.some((range) =>
    range.path === file && line >= range.firstLine && line < range.firstLine + range.lines.length))) return null;
  return { input: { observation: observation.fact, ranges }, regionLine };
}
