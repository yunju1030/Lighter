import "server-only";
import type { TeamEditingState } from "../team-editing";
import type { TeamLayout } from "../team-layout";
import type { TeamCursor } from "../team-presence";
import type { NextRequest } from "next/server";
import { isCommentPoint, type CommentMutation, type CommentThread } from "../team-comments";
import { object } from "./inspection-request";
import { configuredNeon } from "./neon";
import { idPattern, teamSessionHash } from "./team-projects";

export function readCommentMutation(input: unknown): CommentMutation | null {
  if (!object(input)) return null;
  const identifier = (value: unknown): value is string => typeof value === "string" && idPattern.test(value);
  const body = typeof input.body === "string" ? input.body.trim() : "";
  if (input.kind === "resolve" && identifier(input.threadId) && typeof input.resolved === "boolean") {
    return { kind: "resolve", threadId: input.threadId, resolved: input.resolved };
  }
  if (!body || body.length > 2000 || body.includes("\0") || !identifier(input.id)) return null;
  if (input.kind === "reply" && identifier(input.threadId)) return { kind: "reply", id: input.id, threadId: input.threadId, body };
  const point = { x: input.x, y: input.y };
  if (input.kind === "create" && typeof input.frameId === "string" && /^screen:[\d]{1,5}$/.test(input.frameId) && isCommentPoint(point)) {
    return { kind: "create", id: input.id, frameId: input.frameId as `screen:${string}`, body, ...point };
  }
  return null;
}

type CommentRead = { displayName: string; revision: string; threads: CommentThread[] | null;
  editing: TeamEditingState; layout: TeamLayout | null; cursors: TeamCursor[] };

export async function readTeamComments(token: string, teamId: string, known: string | undefined, signal: AbortSignal,
  cursorId?: string, knownLayout?: string): Promise<CommentRead | null> {
  const sql = configuredNeon(signal);
  const [row] = await sql`
    SELECT m.display_name AS "displayName", p.comment_revision::text AS revision, p.work_version::text AS "workVersion",
      p.lock_revision::text AS "lockRevision",
      CASE WHEN ${cursorId ?? null}::uuid IS NOT NULL THEN (
        SELECT jsonb_agg(to_jsonb(peer) ORDER BY peer.id) FROM (
          SELECT c.id, author.display_name AS name, c.point FROM lighter_team_cursors c
          JOIN lighter_team_members author ON author.id = c.member_id
          WHERE c.team_id = p.id AND c.id <> ${cursorId ?? null}::uuid AND c.point IS NOT NULL
            AND c.updated_at > now() - interval '5.5 seconds'
          ORDER BY c.updated_at DESC LIMIT 100
        ) peer
      ) END AS cursors,
      CASE WHEN COALESCE(layout.revision, 0)::text <> ${knownLayout ?? ""} THEN jsonb_build_object(
        'revision', COALESCE(layout.revision, 0)::text, 'positions', COALESCE(layout.positions, '{}'::jsonb)
      ) END AS layout,
      CASE WHEN p.editor_expires_at > clock_timestamp() THEN jsonb_build_object(
        'claimId', p.editor_claim_id, 'memberId', editor.id, 'displayName', editor.display_name
      ) END AS lock,
      CASE WHEN p.comment_revision::text = ${known ?? ""} THEN NULL ELSE (
        SELECT COALESCE(jsonb_agg(jsonb_build_object(
          'id', t.id, 'frameId', t.frame_id, 'x', t.x, 'y', t.y, 'resolved', t.resolved_at IS NOT NULL,
          'messages', (
            SELECT jsonb_agg(jsonb_build_object('id', c.id, 'authorId', a.id, 'author', a.display_name,
              'body', c.body, 'createdAt', c.created_at) ORDER BY (c.id = t.id) DESC, c.created_at, c.id)
            FROM lighter_comment_messages c JOIN lighter_team_members a ON a.id = c.member_id
            WHERE c.team_id = t.team_id AND c.thread_id = t.id
          )) ORDER BY t.created_at, t.id), '[]'::jsonb)
        FROM lighter_comment_threads t WHERE t.team_id = p.id
      ) END AS threads
    FROM lighter_team_projects p JOIN lighter_team_members m ON COALESCE(p.parent_id,p.id) = m.team_id
    JOIN lighter_team_sessions s ON s.id = m.session_id
    LEFT JOIN lighter_team_members editor ON editor.id = p.editor_member_id
    LEFT JOIN lighter_team_layouts layout ON layout.team_id = p.id
    WHERE p.id = ${teamId}::uuid AND s.token_hash = ${token} AND s.expires_at > now()`;
  return row ? { displayName: row.displayName, revision: row.revision, threads: row.threads, layout: row.layout, cursors: row.cursors ?? [],
    editing: { workVersion: row.workVersion, lockRevision: row.lockRevision, lock: row.lock } } : null;
}

export async function writeTeamComment(request: NextRequest, teamId: string, command: CommentMutation) {
  const token = await teamSessionHash(request);
  if (!token) return "denied";
  const sql = configuredNeon(request.signal);
  const membership = sql`SELECT m.id, p.id AS team_id FROM lighter_team_members m
    JOIN lighter_team_sessions s ON s.id = m.session_id
    JOIN lighter_team_projects p ON m.team_id = COALESCE(p.parent_id,p.id)
    WHERE p.id = ${teamId}::uuid AND s.token_hash = ${token} AND s.expires_at > now()`;

  if (command.kind === "create") {
    const [row] = await sql`WITH member AS (${membership}),
      changed AS (
        INSERT INTO lighter_comment_threads (team_id, id, frame_id, x, y)
        SELECT p.id, ${command.id}::uuid, ${command.frameId}, ${command.x}, ${command.y}
        FROM lighter_team_projects p JOIN member ON member.team_id = p.id
        WHERE p.snapshot->'project'->'screens' @> jsonb_build_array(jsonb_build_object('id', ${command.frameId}::text))
        ON CONFLICT (team_id, id) DO NOTHING RETURNING team_id, id
      ), message AS (
        INSERT INTO lighter_comment_messages (team_id, id, thread_id, member_id, body)
        SELECT changed.team_id, changed.id, changed.id, member.id, ${command.body} FROM changed JOIN member ON member.team_id = changed.team_id
        RETURNING team_id
      ), bump AS (
        UPDATE lighter_team_projects p SET comment_revision = comment_revision + 1 FROM message
        WHERE p.id = message.team_id RETURNING p.id
      ) SELECT EXISTS (SELECT 1 FROM member) AS allowed,
        EXISTS (SELECT 1 FROM bump) OR EXISTS (
          SELECT 1 FROM lighter_comment_messages c JOIN member ON c.team_id = member.team_id AND c.member_id = member.id
          WHERE c.id = ${command.id}::uuid AND c.thread_id = c.id
        ) AS saved`;
    return row.allowed ? row.saved ? "ok" : "missing" : "denied";
  }

  if (command.kind === "reply") {
    const [row] = await sql`WITH member AS (${membership}), target AS (
        SELECT t.team_id, t.id, member.id AS actor FROM lighter_comment_threads t JOIN member ON member.team_id = t.team_id
        WHERE t.id = ${command.threadId}::uuid AND t.resolved_at IS NULL FOR UPDATE OF t
      ), changed AS (
        INSERT INTO lighter_comment_messages (team_id, id, thread_id, member_id, body)
        SELECT team_id, ${command.id}::uuid, id, actor, ${command.body} FROM target
        ON CONFLICT (team_id, id) DO NOTHING RETURNING team_id
      ), bump AS (
        UPDATE lighter_team_projects p SET comment_revision = comment_revision + 1 FROM changed
        WHERE p.id = changed.team_id RETURNING p.id
      ) SELECT EXISTS (SELECT 1 FROM member) AS allowed,
        EXISTS (SELECT 1 FROM bump) OR EXISTS (
          SELECT 1 FROM lighter_comment_messages c JOIN member ON c.team_id = member.team_id AND c.member_id = member.id
          WHERE c.id = ${command.id}::uuid AND c.thread_id = ${command.threadId}::uuid
        ) AS saved`;
    return row.allowed ? row.saved ? "ok" : "missing" : "denied";
  }

  const [row] = await sql`WITH member AS (${membership}), changed AS (
      UPDATE lighter_comment_threads t
      SET resolved_at = CASE WHEN ${command.resolved} THEN now() ELSE NULL END
      FROM member WHERE t.team_id = member.team_id AND t.id = ${command.threadId}::uuid
        AND (t.resolved_at IS NOT NULL) <> ${command.resolved}
      RETURNING t.team_id
    ), bump AS (
      UPDATE lighter_team_projects p SET comment_revision = comment_revision + 1 FROM changed
      WHERE p.id = changed.team_id RETURNING p.id
    ) SELECT EXISTS (SELECT 1 FROM member) AS allowed,
      EXISTS (SELECT 1 FROM lighter_comment_threads t JOIN member ON member.team_id = t.team_id
        WHERE t.id = ${command.threadId}::uuid) AS saved`;
  return row.allowed ? row.saved ? "ok" : "missing" : "denied";
}
