import type { CanvasView } from "./import-project";

export type TeamLayout = { revision: string; positions: NonNullable<CanvasView["framePositions"]> };
