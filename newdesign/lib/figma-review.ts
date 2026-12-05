export type FigmaReview = {
  url: string;
  name: string;
  status: "complete" | "unavailable";
  findings: { typeId?: string; severity?: "red" | "yellow"; title: string; evidence: string; reason: string; verification: string; improvement: string; x: number; y: number }[];
};

export const figmaReviewFile = "lighter-figma-review.json";

export function parseFigmaReview(value: unknown): FigmaReview | undefined {
  if (!value || typeof value !== "object") return;
  const review = value as FigmaReview;
  if (typeof review.url !== "string" || !/^https:\/\/www\.figma\.com\/design\/[\w/]+\?node-id=\d+-\d+$/.test(review.url) ||
      typeof review.name !== "string" || review.name.length > 160 ||
      !["complete", "unavailable"].includes(review.status) || !Array.isArray(review.findings) || review.findings.length > 40) return;
  if (!review.findings.every((item) => item &&
      [item.title, item.evidence, item.reason, item.verification, item.improvement].every((text) => typeof text === "string" && text.length <= 2000) &&
      [item.x, item.y].every((coordinate) => Number.isFinite(coordinate) && coordinate >= 0 && coordinate <= 1))) return;
  return review;
}
