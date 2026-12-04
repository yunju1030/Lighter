import type { HistoryId, Project } from "./domain";
import type { ReviewRevision } from "./review-revision";

export type TeamEditingState = {
  workVersion: string;
  lockRevision: string;
  lock: { claimId: string; memberId: string; displayName: string } | null;
};

export type TeamWorktree = {
  version: string;
  project: Project;
  files: Record<string, string>;
};

export type TeamEditCommand =
  | { kind: "acquire"; token: string }
  | { kind: "renew" | "release"; token: string; claimId: string }
  | { kind: "apply"; token: string; claimId: string; version: string; revision: ReviewRevision }
  | { kind: "undo"; token: string; claimId: string; version: string; historyId: HistoryId };

export function newerTeamEditing(current: TeamEditingState, incoming: TeamEditingState): TeamEditingState {
  const order = BigInt(incoming.lockRevision) - BigInt(current.lockRevision);
  const lock = order > BigInt(0) || (order === BigInt(0) && !incoming.lock) ? incoming : current;
  const workVersion = BigInt(incoming.workVersion) > BigInt(current.workVersion) ? incoming.workVersion : current.workVersion;
  return lock.workVersion === workVersion ? lock : { ...lock, workVersion };
}
