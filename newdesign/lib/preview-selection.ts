import type { PageId, ProjectId, SourceLocation } from "./domain";

export const previewElementSelector = "button, a, label, p, h1, h2, h3, h4, h5, h6, li";

export type PreviewRect = { x: number; y: number; width: number; height: number };
export type PreviewSource = { text: string; location: SourceLocation };

export type PickedPreviewElement = {
  id: number;
  text: string;
  context: string;
  source: SourceLocation | null;
  rect: PreviewRect | null;
  frame: HTMLIFrameElement;
  keyboard: boolean;
  restoreFocus(): void;
};

export type CanvasElementSelection = PickedPreviewElement & { projectId: ProjectId; pageId: PageId };

export function isPreviewElementId(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export function isPreviewRect(value: unknown): value is PreviewRect | null {
  if (value === null) return true;
  if (!value || typeof value !== "object") return false;
  const rect = value as Record<string, unknown>;
  return [rect.x, rect.y, rect.width, rect.height].every(
    (side) => typeof side === "number" && Number.isFinite(side) && side >= 0 && side <= 10_000_000,
  ) && (rect.width as number) > 0 && (rect.height as number) > 0;
}
