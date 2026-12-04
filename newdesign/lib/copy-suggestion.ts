import type { FileId, PageId, ProjectId, ScreenId, SourceLocation, VersionId } from "./domain";

export const copyLimit = 1600;
export type CopyRequest = {
  kind: "copy" | "flow";
  current: string;
  context: string;
  instruction: string;
  draft: string;
};
export type CopyAnswer = { kind: "copy" | "flow" | "insufficient"; text: string; reason: string };
export type CopyTarget = {
  projectId: ProjectId;
  pageId: PageId;
  screenId: ScreenId;
  elementId: number;
  fileId: FileId;
  versionId: VersionId;
  location: SourceLocation | null;
  before: string;
};
export type CopyPatch = { target: CopyTarget; text: string };

function bounded(value: unknown, max: number): value is string {
  return typeof value === "string" && value.length <= max;
}

export function readCopyRequest(value: unknown): CopyRequest | null {
  if (!value || typeof value !== "object") return null;
  const { kind, current, context, instruction, draft } = value as Record<string, unknown>;
  if ((kind !== "copy" && kind !== "flow") || !bounded(current, 4000) || !current.trim() ||
      !bounded(context, 700) || !bounded(instruction, 800) || !bounded(draft, copyLimit)) return null;
  return { kind, current, context, instruction, draft };
}

export function readCopyAnswer(value: unknown): CopyAnswer | null {
  if (!value || typeof value !== "object") return null;
  const { kind, text, reason } = value as Record<string, unknown>;
  if ((kind !== "copy" && kind !== "flow" && kind !== "insufficient") ||
      !bounded(text, copyLimit) || !bounded(reason, 1000) || !reason.trim() ||
      (kind !== "insufficient" && !text.trim()) || (kind === "insufficient" && text.trim())) return null;
  return { kind, text: text.trim(), reason: reason.trim() };
}
