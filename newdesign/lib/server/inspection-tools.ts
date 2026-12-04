import "server-only";
import type { InspectionInput } from "../inspection-input";

export { searchEvidence } from "./evidence.mjs";

/** Returns the selected flow from a browser-prepared inspection payload. */
export function getInspectionJourney(input: InspectionInput | null) {
  return input?.journey ?? null;
}

/** Resolves a stored connection ID within the prepared flow, never a path or a URL. */
export function readInspectionSource(input: InspectionInput | null, connectionId: string) {
  return input?.sources.find((entry) => entry.connectionId === connectionId)?.excerpts ?? [];
}
