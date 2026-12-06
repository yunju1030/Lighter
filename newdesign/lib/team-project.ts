import type { SavedProject } from "./import-project";

type TeamReview = NonNullable<SavedProject["personalImportReview"]>;
export type TeamInspection = { state: "running" | "done" | "failed"; review?: TeamReview; error?: string; retry(): void };

export type TeamSnapshot = Pick<SavedProject, "project" | "analysis" | "directories" | "lastScreen" | "openedAt"> & { inspectionCache?: { version: string; review: TeamReview } };
export type TeamMember = { id: string; displayName: string; role: "owner" | "member" };
export type TeamProject = { workVersion: string; snapshot: TeamSnapshot; member: TeamMember; code?: string; groupId?: string; reviews?: TeamLink[] };
export type TeamLink = { id: string; name: string; teamName?: string; updatedAt?: string; details?: import("./project-details").ProjectDetails };

export const nameRequired = "표시 이름을 입력해 주세요.";
export function displayNameError(input: string) {
  const name = input.trim();
  return !name ? nameRequired : name.length > 40 || /[\r\n]/.test(name) ? "표시 이름은 한 줄로 40자까지 입력해 주세요." : "";
}

export function normalizeTeamCode(input: string) {
  return input.trim().replace(/[\s-]/g, "").toUpperCase();
}
