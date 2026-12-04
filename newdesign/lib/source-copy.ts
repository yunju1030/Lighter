import { parse, type DefaultTreeAdapterTypes as Tree } from "parse5";
import type { SourceFile } from "./domain";
import type { CopyPatch } from "./copy-suggestion";
import { copyLimit } from "./copy-suggestion";
import { privatePath, walk, type SavedProject } from "./import-project";
import { previewElementSelector } from "./preview-selection";

const selectableTags = new Set(previewElementSelector.split(", "));

export function literalCopy(node: Tree.Element, html: string, file: SourceFile) {
  if (!selectableTags.has(node.tagName) || node.namespaceURI !== "http://www.w3.org/1999/xhtml") return;
  const child = node.childNodes.length === 1 ? node.childNodes[0] : undefined;
  if (!child || !("value" in child) || !child.sourceCodeLocation) return;
  const { startOffset, endOffset, startLine, startCol } = child.sourceCodeLocation;
  const raw = html.slice(startOffset, endOffset);
  const text = child.value.replace(/\s+/g, " ").trim();
  if (!text) return;
  const leading = raw.slice(0, raw.length - raw.trimStart().length);
  const trailing = raw.slice(raw.trimEnd().length);
  const lines = leading.split(/\r\n?|\n/);
  const start = startOffset + leading.length;
  return { text, originalText: child.value, leading, trailing, location: {
    fileId: file.id, versionId: file.workingVersionId,
    start, end: startOffset + raw.trimEnd().length,
    line: startLine + lines.length - 1,
    column: lines.length === 1 ? startCol + leading.length : lines.at(-1)!.length + 1,
  } };
}

export async function prepareCopyPatch(record: SavedProject, patch: CopyPatch) {
  const { target } = patch;
  const { project } = record;
  const file = project.files.find(({ id }) => id === target.fileId);
  const source = target.location;
  const text = patch.text.trim();
  if (!file || !source || !text || text.length > copyLimit || text.includes("\0") ||
      project.id !== target.projectId || file.workingVersionId !== target.versionId ||
      source.fileId !== file.id || source.versionId !== target.versionId || source.start !== target.elementId ||
      privatePath(file.originalPath ?? file.path) ||
      !project.pages.some(({ id, entryFileId }) => id === target.pageId && entryFileId === file.id) ||
      !project.screens.some(({ id, pageId }) => id === target.screenId && pageId === target.pageId)) return null;
  const version = project.versions.find(({ id, fileId }) => id === target.versionId && fileId === file.id);
  const blob = version && record.blobs[version.bytesRef];
  if (!version || !blob) return null;

  const bytes = await blob.arrayBuffer();
  let html: string;
  try {
    html = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }

  const document = parse(html, { scriptingEnabled: true, sourceCodeLocationInfo: true });
  let matched: ReturnType<typeof literalCopy>;
  for (const node of walk(document)) {
    if (!("tagName" in node)) continue;
    const candidate = literalCopy(node, html, file);
    if (candidate?.location.start === source.start && candidate.location.end === source.end &&
        candidate.location.line === source.line && candidate.location.column === source.column &&
        candidate.text === target.before) {
      matched = candidate;
      break;
    }
  }
  if (!matched) return null;

  const encoded = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const updated = html.slice(0, source.start) + encoded + html.slice(source.end);
  const lineStart = Math.max(html.lastIndexOf("\n", source.start - 1), html.lastIndexOf("\r", source.start - 1)) + 1;
  const tail = html.slice(source.end);
  const lineBreak = tail.search(/[\r\n]/);
  const lineEnd = lineBreak < 0 ? html.length : source.end + lineBreak;
  const prefix = new Uint8Array(bytes, 0, Math.min(bytes.byteLength, 3));
  const hasBom = prefix[0] === 0xef && prefix[1] === 0xbb && prefix[2] === 0xbf;
  return {
    file, version, originalText: matched.originalText,
    previewText: (matched.leading + text + matched.trailing).replace(/\r\n?/g, "\n"),
    lines: {
      before: html.slice(lineStart, lineEnd),
      after: html.slice(lineStart, source.start) + encoded + html.slice(source.end, lineEnd),
    },
    bytes: new Blob([hasBom ? "\uFEFF" : "", updated], { type: blob.type }),
    location: { ...source, end: source.start + encoded.length },
    text: text.replace(/\s+/g, " "),
  };
}
