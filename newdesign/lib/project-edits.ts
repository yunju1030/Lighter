import { BlobReader, BlobWriter, ZipWriter } from "@zip.js/zip.js";
import { parse } from "acorn";
import { readSource, sourceLines, type ReviewRevision } from "./review-revision";
import type { ReviewHistoryEvent } from "./review-history";
import type { CopyPatch } from "./copy-suggestion";
import type { FileVersion, HistoryEntry, ProjectId, SourceFile } from "./domain";
import { expandedLimit, zipLimit, type SavedProject } from "./import-project";
import { readProjectRecord, updateProjectRecord } from "./project-storage";
import { prepareCopyPatch } from "./source-copy";

type AppliedEdit = Extract<HistoryEntry, { kind: "apply" }>;

export class ProjectEditError extends Error {}

export function latestAppliedEdit(history: HistoryEntry[]) {
  const reverted = new Set(history.flatMap((entry) => entry.kind === "undo" ? [entry.revertsId] : []));
  return history.findLast((entry): entry is AppliedEdit => entry.kind === "apply" && !reverted.has(entry.id));
}

function workingBytes(record: SavedProject, file: SourceFile) {
  const version = record.project.versions.find(({ id, fileId }) => id === file.workingVersionId && fileId === file.id);
  return version && record.blobs[version.bytesRef];
}

function addVersions(record: SavedProject, additions: { version: FileVersion; bytes?: Blob }[], entry: HistoryEntry): SavedProject {
  const versions = additions.map(({ version }) => version);
  const byFile = new Map(versions.map((version) => [version.fileId, version]));
  const project = {
    ...record.project,
    files: record.project.files.map((file) => {
      const version = byFile.get(file.id);
      return version ? { ...file, workingVersionId: version.id } : file;
    }),
    versions: [...record.project.versions, ...versions],
    history: [...record.project.history, entry],
  };
  const blobs = { ...record.blobs };
  for (const { version, bytes } of additions) if (bytes) blobs[version.bytesRef] = bytes;
  const saved = { ...record, project, blobs };
  if (entry.reviewItemId) {
    const event: ReviewHistoryEvent = {
      operationId: entry.id, projectId: project.id, itemId: entry.reviewItemId, kind: entry.kind, at: entry.at,
      files: [entry.change, ...(entry.additionalChanges ?? [])].map(({ fileId, from, to }) =>
        ({ path: project.files.find((file) => file.id === fileId)!.path, from, to })),
    };
    saved.pendingReviewHistory = [...(record.pendingReviewHistory ?? []), event];
  }
  return saved;
}

const staleMessage = "소스가 바뀌었거나 위치를 확인할 수 없습니다. 현재 미리보기에서 요소를 다시 선택해 주세요.";

export async function applyCopyPatch(patch: CopyPatch, account?: string) {
  const snapshot = await readProjectRecord(patch.target.projectId, account);
  const change = snapshot && await prepareCopyPatch(snapshot, patch);
  if (!change) throw new ProjectEditError(staleMessage);

  const id = crypto.randomUUID();
  const version: FileVersion = {
    id: `version:${id}`, fileId: change.file.id, parentId: change.version.id, bytesRef: `blob:${id}`,
  };
  const record = await updateProjectRecord(patch.target.projectId, (current) => {
    const file = current.project.files.find((item) => item.id === change.file.id);
    if (!file || file.workingVersionId !== change.version.id) throw new ProjectEditError(staleMessage);
    const size = current.project.files.reduce((total, item) =>
      total + (item.id === file.id ? change.bytes.size : workingBytes(current, item)?.size ?? 0), 0);
    if (size > expandedLimit) throw new ProjectEditError("수정 후 파일이 가져오기 용량 한도를 초과합니다.");
    return addVersions(current, [{ version, bytes: change.bytes }], {
      id: `history:${id}`, kind: "apply", proposalId: `proposal:${id}`, at: new Date().toISOString(),
      change: { fileId: file.id, from: file.workingVersionId, to: version.id },
    });
  }, account);
  return { record, text: change.text, location: { ...change.location, versionId: version.id } };
}

export function restoreAppliedEdit(record: SavedProject, expected: AppliedEdit["id"]) {
  const last = latestAppliedEdit(record.project.history);
  if (!last || last.id !== expected) {
    throw new ProjectEditError("저장 이력이 바뀌었습니다. 프로젝트를 다시 열어 주세요.");
  }
  const id = crypto.randomUUID();
  const additions = [last.change, ...(last.additionalChanges ?? [])].map(({ fileId, from, to }) => {
    const file = record.project.files.find((item) => item.id === fileId);
    const previous = record.project.versions.find((version) => version.id === from && version.fileId === fileId);
    const applied = record.project.versions.find((version) => version.id === to && version.fileId === fileId);
    const current = record.project.versions.find((version) => version.id === file?.workingVersionId && version.fileId === fileId);
    if (!file || !previous || !applied || current?.bytesRef !== applied.bytesRef || !record.blobs[previous.bytesRef]) {
      throw new ProjectEditError("현재 파일 버전이 변경 이력과 일치하지 않아 되돌릴 수 없습니다.");
    }
    const version: FileVersion = {
      id: `version:${crypto.randomUUID()}`, fileId, parentId: current.id, bytesRef: previous.bytesRef,
    };
    return { version, change: { fileId, from: current.id, to: version.id } };
  });
  return addVersions(record, additions, {
    id: `history:${id}`, kind: "undo", revertsId: last.id, at: new Date().toISOString(),
    change: additions[0].change, additionalChanges: additions.slice(1).map(({ change }) => change),
    reviewItemId: last.reviewItemId,
  });
}

export function undoCopyPatch(projectId: ProjectId, expected: AppliedEdit["id"], account?: string) {
  return updateProjectRecord(projectId, (record) => restoreAppliedEdit(record, expected), account);
}

const staleReview = "기준 버전이나 원문이 바뀌었습니다. 현재 작업본에서 수정안을 다시 만들어 주세요.";

async function planReview(record: SavedProject, revision: ReviewRevision) {
  if (record.project.id !== revision.projectId || !revision.edits.length) throw new ProjectEditError(staleReview);
  const staged = [];
  for (const fileId of new Set(revision.edits.map((edit) => edit.fileId))) {
    const file = record.project.files.find((item) => item.id === fileId);
    const edits = revision.edits.filter((edit) => edit.fileId === fileId).sort((a, b) => b.startLine - a.startLine);
    const blob = file && workingBytes(record, file);
    if (!file || !blob || edits.some((edit) => edit.path !== file.path || edit.versionId !== file.workingVersionId)) {
      throw new ProjectEditError(staleReview);
    }
    const source = await readSource(blob);
    const eol = source.match(/\r\n|\n|\r/)?.[0] ?? "\n";
    const lines = sourceLines(source);
    let updated = source;
    let lastStart = lines.length + 1;
    for (const edit of edits) {
      const start = lines[edit.startLine - 1];
      const end = lines[edit.endLine - 1];
      if (!start || !end || edit.startLine > edit.endLine || edit.endLine >= lastStart ||
          source.slice(start.start, end.end).replace(/\r\n?/g, "\n") !== edit.before) throw new ProjectEditError(staleReview);
      lastStart = edit.startLine;
      updated = updated.slice(0, start.start) + edit.after.replace(/\n/g, eol) + updated.slice(end.end);
    }
    if (/\.(?:m?js|cjs)$/i.test(file.path)) {
      try { parse(updated, { ecmaVersion: "latest", sourceType: /\.cjs$/i.test(file.path) ? "script" : "module" }); }
      catch { throw new ProjectEditError("수정안의 JavaScript 구문을 확인할 수 없습니다. 새 수정안을 만들어 주세요."); }
    }
    const id = crypto.randomUUID();
    const version: FileVersion = { id: `version:${id}`, fileId, parentId: file.workingVersionId, bytesRef: `blob:${id}` };
    staged.push({ version, bytes: new Blob([updated]), change: { fileId, from: file.workingVersionId, to: version.id } });
  }
  return staged;
}

export async function previewReviewRevision(record: SavedProject, revision: ReviewRevision): Promise<SavedProject> {
  const staged = await planReview(record, revision);
  const working = new Map(staged.map(({ version }) => [version.fileId, version.id]));
  return {
    ...record,
    project: {
      ...record.project,
      files: record.project.files.map((file) => ({ ...file, workingVersionId: working.get(file.id) ?? file.workingVersionId })),
      versions: [...record.project.versions, ...staged.map(({ version }) => version)],
    },
    blobs: { ...record.blobs, ...Object.fromEntries(staged.map(({ version, bytes }) => [version.bytesRef, bytes])) },
  };
}

function commitStagedReview(current: SavedProject, revision: ReviewRevision, staged: Awaited<ReturnType<typeof planReview>>) {
  const planned = new Map(staged.map((entry) => [entry.version.fileId, entry]));
  // A file version and its bytes are immutable. Verify the bases again before the write.
  if (staged.some(({ change }) => !current.project.files.some((file) =>
    file.id === change.fileId && file.workingVersionId === change.from))) throw new ProjectEditError(staleReview);
  const size = current.project.files.reduce((total, file) =>
    total + (planned.get(file.id)?.bytes.size ?? workingBytes(current, file)?.size ?? 0), 0);
  if (size > expandedLimit) throw new ProjectEditError("수정 후 파일이 가져오기 용량 한도를 초과합니다.");
  return addVersions(current, staged, {
    id: `history:${revision.id}`, kind: "apply", proposalId: `proposal:${revision.id}`, at: new Date().toISOString(),
    change: staged[0].change, additionalChanges: staged.slice(1).map(({ change }) => change), reviewItemId: revision.itemId,
  });
}

export async function stageReviewRevision(record: SavedProject, revision: ReviewRevision) {
  return commitStagedReview(record, revision, await planReview(record, revision));
}

export async function applyReviewRevision(revision: ReviewRevision, account?: string) {
  const snapshot = await readProjectRecord(revision.projectId, account);
  if (!snapshot) throw new ProjectEditError(staleReview);
  const staged = await planReview(snapshot, revision);
  return updateProjectRecord(revision.projectId, (current) => commitStagedReview(current, revision, staged), account);
}

export async function sendReviewHistory(projectId: ProjectId, events: readonly ReviewHistoryEvent[], account?: string) {
  if (!events.length) return null;
  const acknowledged = new Set<HistoryEntry["id"]>();
  for (const event of events) {
    const response = await fetch("/api/review-history", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(event),
      signal: AbortSignal.timeout(12_000),
    }).catch(() => null);
    if (!response?.ok) break;
    acknowledged.add(event.operationId);
  }
  if (!acknowledged.size) return null;
  return updateProjectRecord(projectId, (record) => ({
    ...record, pendingReviewHistory: record.pendingReviewHistory?.filter(({ operationId }) => !acknowledged.has(operationId)),
  }), account);
}

export async function exportWorkingZip(projectId: ProjectId, account?: string) {
  const record = await readProjectRecord(projectId, account);
  if (!record) throw new ProjectEditError("저장된 프로젝트를 찾을 수 없습니다.");
  const writer = new ZipWriter(new BlobWriter("application/zip"), { level: 9 });
  try {
    for (const directory of record.directories ?? []) await writer.add(directory + "/", undefined, { directory: true });
    for (const file of record.project.files) {
      const blob = workingBytes(record, file);
      if (!blob) throw new ProjectEditError("작업 사본에서 누락된 파일이 있어 ZIP을 만들 수 없습니다.");
      await writer.add(file.originalPath ?? file.path, new BlobReader(blob));
    }
  } catch (error) {
    await writer.close().catch(() => {});
    throw error;
  }
  const zip = await writer.close();
  if (zip.size > zipLimit) throw new ProjectEditError("수정본 ZIP이 가져오기 용량 한도를 초과합니다.");
  return { zip, name: `${record.project.name}-수정본.zip` };
}
