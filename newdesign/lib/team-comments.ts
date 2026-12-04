import type { ScreenId } from "./domain";

export type CommentPoint = { x: number; y: number };
export type CommentViewport = CommentPoint & { width: number; height: number };
export type CommentMessage = { id: string; authorId: string; author: string; body: string; createdAt: string };
export type CommentThread = CommentPoint & {
  id: string; frameId: ScreenId; resolved: boolean; messages: CommentMessage[];
};
export type CommentSnapshot = { revision: string; threads: CommentThread[] };

export type CommentMutation =
  | ({ kind: "create"; id: string; frameId: ScreenId; body: string } & CommentPoint)
  | { kind: "reply"; id: string; threadId: string; body: string }
  | { kind: "resolve"; threadId: string; resolved: boolean };

export function isCommentPoint(value: unknown): value is CommentPoint {
  const point = value as Partial<CommentPoint> | null;
  return !!point && [point.x, point.y].every((n) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1_000_000);
}

export function isCommentViewport(value: unknown): value is CommentViewport {
  const viewport = value as Partial<CommentViewport> | null;
  return !!viewport && [viewport.width, viewport.height].every((n) =>
    typeof n === "number" && Number.isFinite(n) && n > 0 && n <= 10_000) && isCommentPoint(viewport);
}
