import "server-only";
import type { NextRequest } from "next/server";
import { privatePath, readProject } from "../import-project";
import { latestAppliedEdit, ProjectEditError, restoreAppliedEdit, stageReviewRevision } from "../project-edits";
import type { ReviewRevision } from "../review-revision";
import type { TeamSnapshot } from "../team-project";
import type { TeamEditCommand, TeamEditingState, TeamWorktree } from "../team-editing";
import { array, object, text } from "./inspection-request";
import { configuredNeon } from "./neon";
import { idPattern, teamSessionHash } from "./team-projects";

export function readTeamEdit(input: unknown, id: string): TeamEditCommand | null {
  if (!object(input) || typeof input.token !== "string" || !idPattern.test(input.token)) return null;
  const token = input.token;
  if (input.kind === "acquire") return { kind: input.kind, token };
  if (typeof input.claimId !== "string" || !idPattern.test(input.claimId)) return null;
  const claimId = input.claimId;
  if (input.kind === "renew" || input.kind === "release") return { kind: input.kind, token, claimId };
  if (typeof input.version !== "string" || !/^\d{1,18}$/.test(input.version)) return null;
  const version = input.version;
  if (input.kind === "undo" && typeof input.historyId === "string" && input.historyId.startsWith("history:") &&
      idPattern.test(input.historyId.slice(8))) return { kind: "undo", token, claimId, version, historyId: input.historyId as `history:${string}` };
  const revision = input.revision;
  if (input.kind !== "apply" || !object(revision) || typeof revision.id !== "string" || !idPattern.test(revision.id) ||
      revision.projectId !== `project:${id}` || typeof revision.itemId !== "string" || !/^review:[a-f0-9]{64}$/.test(revision.itemId) ||
      !text(revision.reason, 400) || !array(revision.edits, 8) || !revision.edits.length) return null;
  const lineNumber = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) >= 1 && Number(value) <= 100_100;
  for (const edit of revision.edits) {
    if (!object(edit) || !text(edit.fileId, 120) || !/^file:\d+$/.test(edit.fileId) ||
        !text(edit.versionId, 120) || !/^version:[\w:-]+$/.test(edit.versionId) ||
        !text(edit.path, 1024) || !/\.(?:html?|m?js|cjs)$/i.test(edit.path) || privatePath(edit.path) ||
        !lineNumber(edit.startLine) || !lineNumber(edit.endLine) || edit.endLine < edit.startLine || edit.endLine - edit.startLine > 14 ||
        typeof edit.before !== "string" || edit.before.length > 33_000 ||
        typeof edit.after !== "string" || edit.after.length > 5000 || edit.after.includes("\0")) return null;
  }
  return { kind: "apply", token, claimId, version, revision: revision as ReviewRevision };
}

export class TeamEditError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

const lockLost = "편집권이 만료되었거나 다른 팀원이 편집 중입니다. 편집권을 다시 받아 주세요.";
const stale = "공유 작업본이 바뀌었습니다. 최신 버전에서 다시 시도해 주세요.";

export async function teamEditingCommand(request: NextRequest, id: string, command: TeamEditCommand) {
  const hash = await teamSessionHash(request);
  if (!hash) throw new TeamEditError("팀 편집에 접근할 수 없습니다.", 404);
  const sql = configuredNeon(request.signal);
  const member = sql`SELECT m.id, m.display_name FROM lighter_team_members m
    JOIN lighter_team_sessions s ON m.session_id = s.id
    JOIN lighter_team_projects p ON m.team_id = COALESCE(p.parent_id,p.id)
    WHERE p.id = ${id}::uuid AND s.token_hash = ${hash} AND s.expires_at > now()`;
  const verifyMember = async () => {
    if (!(await member).length) throw new TeamEditError("팀 편집에 접근할 수 없습니다.", 404);
  };

  if (command.kind === "acquire") {
    const [row] = await sql`WITH member AS (${member}) UPDATE lighter_team_projects p
      SET editor_member_id = member.id, editor_token = ${command.token}::uuid,
          editor_claim_id = CASE WHEN p.editor_token = ${command.token}::uuid AND p.editor_expires_at > clock_timestamp()
            THEN p.editor_claim_id ELSE ${crypto.randomUUID()}::uuid END,
          editor_expires_at = clock_timestamp() + interval '28 seconds', lock_revision = lock_revision + 1
      FROM member WHERE p.id = ${id}::uuid AND (
        p.editor_expires_at IS NULL OR p.editor_expires_at <= clock_timestamp()
        OR (p.editor_token = ${command.token}::uuid AND p.editor_member_id = member.id))
      RETURNING p.editor_claim_id AS "claimId", p.work_version::text AS "workVersion", p.lock_revision::text AS "lockRevision",
        member.id AS "memberId", member.display_name AS "displayName"`;
    if (!row) {
      await verifyMember();
      throw new TeamEditError("다른 팀원이 먼저 편집을 시작했습니다.", 409);
    }
    return { workVersion: row.workVersion, lockRevision: row.lockRevision,
      lock: { claimId: row.claimId, memberId: row.memberId, displayName: row.displayName } } satisfies TeamEditingState;
  }

  if (command.kind === "release" || command.kind === "renew") {
    const update = command.kind === "release"
      ? sql`editor_member_id = NULL, editor_token = NULL, editor_claim_id = NULL, editor_expires_at = NULL, lock_revision = lock_revision + 1`
      : sql`editor_expires_at = clock_timestamp() + interval '28 seconds'`;
    const [row] = await sql`WITH member AS (${member}) UPDATE lighter_team_projects p SET ${update}
      FROM member WHERE p.id = ${id}::uuid AND p.editor_member_id = member.id AND p.editor_token = ${command.token}::uuid
        AND p.editor_claim_id = ${command.claimId}::uuid AND p.editor_expires_at > clock_timestamp()
      RETURNING p.work_version::text AS "workVersion", p.lock_revision::text AS "lockRevision", p.editor_claim_id AS "claimId",
        member.id AS "memberId", member.display_name AS "displayName"`;
    if (!row) { await verifyMember(); throw new TeamEditError(lockLost, 409); }
    return { workVersion: row.workVersion, lockRevision: row.lockRevision,
      lock: row.claimId ? { claimId: row.claimId, memberId: row.memberId, displayName: row.displayName } : null } satisfies TeamEditingState;
  }

  if (command.kind !== "apply" && command.kind !== "undo") throw new TeamEditError("편집 요청을 확인해 주세요.", 400);
  const [base] = await sql`WITH member AS (${member})
    SELECT p.snapshot, p.work_version::text AS version,
      p.editor_member_id = member.id AND p.editor_token = ${command.token}::uuid AND p.editor_claim_id = ${command.claimId}::uuid
        AND p.editor_expires_at > clock_timestamp() AS authorized,
      CASE WHEN p.editor_member_id = member.id AND p.editor_token = ${command.token}::uuid
        AND p.editor_claim_id = ${command.claimId}::uuid AND p.editor_expires_at > clock_timestamp() AND p.work_version::text = ${command.version}
        THEN encode(p.archive, 'base64') END AS archive
    FROM lighter_team_projects p JOIN member ON true WHERE p.id = ${id}::uuid`;
  if (!base) throw new TeamEditError("팀 편집에 접근할 수 없습니다.", 404);
  if (!base.authorized) throw new TeamEditError(lockLost, 409);
  if (base.version !== command.version) throw new TeamEditError(stale, 409);

  const snapshot: TeamSnapshot = base.snapshot;
  const draft = await readProject(new File([new Uint8Array(Buffer.from(base.archive, "base64"))], "team-original.zip"), () => {});
  const needed = new Set(snapshot.project.files.flatMap((file) =>
    snapshot.project.versions.filter((version) => version.id === file.workingVersionId).map(({ bytesRef }) => bytesRef)));
  const latest = latestAppliedEdit(snapshot.project.history);
  if (command.kind === "undo" && latest) {
    for (const { from } of [latest.change, ...(latest.additionalChanges ?? [])]) {
      const previous = snapshot.project.versions.find(({ id }) => id === from);
      if (previous) needed.add(previous.bytesRef);
    }
  }
  const additional = [...needed].filter((ref) => !(ref in draft.blobs));
  if (additional.length) {
    const rows = await sql`SELECT bytes_ref, encode(contents, 'base64') AS data
      FROM lighter_team_version_blobs WHERE team_id = ${id}::uuid AND bytes_ref = ANY(${additional}::text[])`;
    for (const row of rows) draft.blobs[row.bytes_ref] = new Blob([new Uint8Array(Buffer.from(row.data, "base64"))]);
  }
  const record = { ...snapshot, blobs: draft.blobs };
  let updated;
  try {
    updated = command.kind === "apply" ? await stageReviewRevision(record, command.revision) : restoreAppliedEdit(record, command.historyId);
  } catch (error) {
    if (error instanceof ProjectEditError) throw new TeamEditError(error.message, 409);
    throw error;
  }
  const recent = updated.project.history.at(-1)!;
  const event = updated.pendingReviewHistory?.[0];
  const bytes = await Promise.all(Object.entries(updated.blobs).filter(([ref]) => !(ref in record.blobs))
    .map(async ([ref, blob]) => ({ ref, data: Buffer.from(await blob.arrayBuffer()).toString("base64") })));
  const [saved] = await sql`WITH member AS (${member}), changed AS (
      UPDATE lighter_team_projects p SET snapshot = jsonb_set(p.snapshot - 'inspectionCache' - 'inspectionProgress' - 'inspectionLease', '{project}', ${JSON.stringify(updated.project)}::jsonb),
        work_version = work_version + 1, repository_updated_at = now()
      FROM member WHERE p.id = ${id}::uuid AND p.editor_member_id = member.id AND p.editor_token = ${command.token}::uuid
        AND p.editor_claim_id = ${command.claimId}::uuid AND p.editor_expires_at > clock_timestamp() AND p.work_version::text = ${command.version}
      RETURNING p.id, p.work_version::text AS version, member.id AS actor
    ), stored AS (
      INSERT INTO lighter_team_version_blobs (team_id, bytes_ref, contents)
      SELECT changed.id, file.ref, decode(file.data, 'base64') FROM changed,
        jsonb_to_recordset(${JSON.stringify(bytes)}::jsonb) AS file(ref text, data text)
    ), logged AS (
      INSERT INTO lighter_review_history (operation_id, project_id, review_item_id, kind, files, summary, actor, occurred_at)
      SELECT ${recent.id}, ${snapshot.project.id}, ${event?.itemId ?? ""}, ${recent.kind}, ${JSON.stringify(event?.files ?? [])}::jsonb,
        ${recent.kind === "apply" ? "팀 작업본 수정안 적용" : "팀 작업본 수정안 되돌림"}, changed.actor::text, ${recent.at}::timestamptz
      FROM changed WHERE ${!!event}
      ON CONFLICT (operation_id) DO NOTHING
    ) SELECT version FROM changed`;
  if (!saved) {
    const [current] = await sql`WITH member AS (${member}) SELECT
      p.editor_member_id = member.id AND p.editor_token = ${command.token}::uuid
        AND p.editor_claim_id = ${command.claimId}::uuid AND p.editor_expires_at > clock_timestamp() AS authorized
      FROM lighter_team_projects p JOIN member ON true WHERE p.id = ${id}::uuid`;
    if (!current) throw new TeamEditError("팀 편집에 접근할 수 없습니다.", 404);
    throw new TeamEditError(current.authorized ? stale : lockLost, 409);
  }
  return { version: saved.version };
}

export async function readTeamWorktree(request: NextRequest, id: string): Promise<TeamWorktree | null> {
  const hash = await teamSessionHash(request);
  if (!hash) return null;
  const sql = configuredNeon(request.signal);
  const [row] = await sql`SELECT p.work_version::text AS version, p.snapshot->'project' AS project, COALESCE((
      SELECT jsonb_object_agg(b.bytes_ref, encode(b.contents, 'base64'))
      FROM jsonb_array_elements(p.snapshot->'project'->'files') f
      JOIN jsonb_array_elements(p.snapshot->'project'->'versions') v ON v->>'id' = f->>'workingVersionId'
      JOIN lighter_team_version_blobs b ON b.team_id = p.id AND b.bytes_ref = v->>'bytesRef'
    ), '{}'::jsonb) AS files
    FROM lighter_team_projects p JOIN lighter_team_members m ON m.team_id = COALESCE(p.parent_id,p.id)
    JOIN lighter_team_sessions s ON s.id = m.session_id
    WHERE p.id = ${id}::uuid AND s.token_hash = ${hash} AND s.expires_at > now()`;
  return row ? { version: row.version, project: row.project, files: row.files } : null;
}
