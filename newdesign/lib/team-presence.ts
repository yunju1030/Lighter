import type { ScreenId } from "./domain";

export type CursorPoint = { x: number; y: number; frameId?: ScreenId };
export type TeamCursor = { id: string; name: string; point: CursorPoint };
export const cursorInterval = 120;

export function isCursorPoint(value: unknown): value is CursorPoint {
  if (!value || typeof value !== "object") return false;
  const point = value as Partial<CursorPoint>;
  const coordinate = (number: unknown) => typeof number === "number" && Number.isFinite(number) && Math.abs(number) <= 1_000_000;
  return coordinate(point.x) && coordinate(point.y) &&
    (point.frameId === undefined || (typeof point.frameId === "string" && /^screen:\d{1,5}$/.test(point.frameId) &&
      point.x! >= 0 && point.y! >= 0));
}
