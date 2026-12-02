export const maxImageSize = 10 * 1024 * 1024;
export const imageTypes = ["image/png", "image/jpeg", "image/webp"] as const;
export type ImageType = typeof imageTypes[number];
export type ImageRegion = { x: number; y: number; width: number; height: number };
export function validRegion(region: ImageRegion) {
  return [region.x, region.y, region.width, region.height].every((value) => Number.isFinite(value) && value >= 0 && value <= 1)
    && region.width >= .01 && region.height >= .01
    && region.x + region.width <= 1 && region.y + region.height <= 1;
}
export type ImageFinding = {
  typeId: string;
  ruleVersion?: string;
  inputVersion?: string;
  severity?: import("../inspection-rules").Severity;
  element?: string;
  missingEvidence?: string;
  nodeId?: string;
  prototypeDestination?: string;
  evidence: string;
  observation: string;
  reason: string;
  verification: string;
  improvement: string;
  paidOptionEvidence?: string;
  selectionEvidence?: string;
  x: number;
  y: number;
};
export type ImageScan = {
  id: string;
  name: string;
  mime: ImageType;
  status: "running" | "complete" | "failed";
  findings: ImageFinding[] | null;
  response_model?: string | null;
  figma_source?: FigmaSource | null;
  error: string | null;
  retry_allowed: boolean;
  stored: boolean;
  region?: ImageRegion | null;
  created: string;
};
export function imageHref(project: string, scan: string) {
  return "/projects/" + encodeURIComponent(project) + "/image/" + encodeURIComponent(scan);
}
import type { FigmaSource } from "../figma/types";
