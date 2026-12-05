import type { SavedProject } from "./import-project";
import { previewDocument } from "./preview-document";
import { previewReviewRevision } from "./project-edits";
import type { ReviewRevision } from "./review-revision";

export async function compareReviewRevision(record: SavedProject, revision: ReviewRevision, path: string, line?: number) {
  const patched = await previewReviewRevision(record, revision);
  let afterLine = line;
  if (line !== undefined) for (const edit of revision.edits) {
    if (edit.path !== path || edit.startLine > line) continue;
    const afterLength = edit.after.split("\n").length;
    afterLine! += line <= edit.endLine ? Math.min(line - edit.startLine, afterLength - 1) - (line - edit.startLine)
      : afterLength - (edit.endLine - edit.startLine + 1);
  }
  const [before, after] = await Promise.all([
    previewDocument(record, path, "", "", { line }),
    previewDocument(patched, path, "", "", { line: afterLine }),
  ]);
  return { revision, before: before.markup, after: after.markup };
}
