import type { SavedProject } from "./import-project";

export type ProjectDetails = { kind: "ZIP" | "Figma"; warnings?: number; cautions?: number; flowReview?: boolean };

export function projectDetails(record: Pick<SavedProject, "workingImportReview" | "personalImportReview" | "personalInspections" | "flowInspections">
  & { project: Pick<SavedProject["project"], "figma"> }): ProjectDetails {
  const figma = record.project.figma;
  const review = record.workingImportReview?.review ?? record.personalImportReview;
  const legacy = Object.values(record.personalInspections ?? {}).flatMap((item) => item && !item.error ? [item.findings] : []);
  const findings = figma?.status === "complete" ? figma.findings : review?.findings ??
    (legacy.length ? [...new Map(legacy.flat().map((item) => [item.id, item])).values()] : undefined);
  const warnings = findings?.filter((item) => item.severity === "red").length;
  return { kind: figma ? "Figma" : "ZIP", warnings,
    cautions: findings && warnings !== undefined ? findings.length - warnings : undefined,
    flowReview: Object.values(record.flowInspections ?? {}).some((item) => item?.status === "complete") || undefined };
}
