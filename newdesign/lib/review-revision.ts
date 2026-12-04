import type { FileId, ProjectId, VersionId } from "./domain";

export type ReviewRange = {
  id: number; fileId: FileId; path: string; versionId: VersionId; firstLine: number; lines: string[];
};
export type ReviewRevisionInput = { observation: string; ranges: ReviewRange[] };
export type ReviewEdit = {
  fileId: FileId; path: string; versionId: VersionId;
  startLine: number; endLine: number; before: string; after: string;
};
export type ReviewRevision = {
  id: string; projectId: ProjectId; itemId: string; reason: string; edits: ReviewEdit[];
};

export function sourceLines(source: string) {
  let offset = 0;
  return source.split(/(\r\n|\n|\r)/).flatMap((part, index) => {
    const start = offset;
    offset += part.length;
    return index % 2 ? [] : [{ start, end: offset, text: part }];
  });
}

export function readSource(blob: Blob) {
  return blob.arrayBuffer().then((bytes) => new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes));
}
