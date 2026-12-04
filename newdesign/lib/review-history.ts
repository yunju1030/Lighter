import type { HistoryId, ProjectId, VersionId } from "./domain";

export type ReviewHistoryEvent = {
  operationId: HistoryId; projectId: ProjectId; itemId: string; kind: "apply" | "undo"; at: string;
  files: { path: string; from: VersionId; to: VersionId }[];
};
