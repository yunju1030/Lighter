import type { SavedProject } from "./import-project";

/** Undo creates a new version pointing at earlier bytes. Identify the inspected content. */
export function changedInspectionSource(project: SavedProject["project"]) {
  const bytes = new Map(project.versions.map((version) => [version.id, version.bytesRef]));
  const changed = project.files.filter((file) => bytes.get(file.workingVersionId) !== bytes.get(file.originalVersionId));
  return changed.length ? JSON.stringify(changed.map((file) => [file.id, bytes.get(file.workingVersionId)])) : "";
}

export async function workingInspectionSnapshot(record: SavedProject) {
  const { extractCodeGraph } = await import("./journey-extract");
  const project = { ...record.project, files: record.project.files.map((file) => ({ ...file, originalVersionId: file.workingVersionId })) };
  const analysis = record.analysis && { ...record.analysis, graph: await extractCodeGraph(project, record.blobs) };
  return { ...record, project, analysis };
}
